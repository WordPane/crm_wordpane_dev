import { hasTeamModule } from "@/lib/access/team-modules";
import { addDays, format, parseISO } from "date-fns";
import {
  and,
  asc,
  between,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import {
  inColumn,
  requireTeam,
  visibleProjectScope,
  type ProjectScope,
  type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import {
  charges,
  companies,
  dealStages,
  deals,
  meetings,
  milestones,
  projects,
  projectStatuses,
  tasks,
  taskStatuses,
} from "@/lib/db/schema";
import { dealScope } from "@/lib/queries/deals";
import { listMyPersonalActions } from "@/lib/queries/personal-actions";
import { meetingScope } from "@/lib/queries/meetings";
import { completedTaskCondition, openTaskCondition } from "@/lib/queries/operational-filters";
import { taskAssignedTo } from "@/lib/tasks/assignees";
import { chargeStatusLabels } from "@/lib/validations/finance";
import { milestoneStatusLabels } from "@/lib/validations/project";
import { businessToday, formatCurrency } from "@/lib/utils/format";

import {
  CHARGE_EVENT_COLOR,
  MEETING_EVENT_COLOR,
  type CalendarEvent,
  type CalendarEventFilters,
  type CalendarEventType,
  type CalendarFilterOptions,
  type CalendarSummary,
} from "./calendar.types";

export * from "./calendar.types";

const companyName = sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`;

/** Fuso do negócio (mesmo de SQL_TODAY). */
const BUSINESS_TZ = "America/Sao_Paulo";

/** Data de hoje no fuso da aplicação — comparação lexicográfica funciona. */
function todayStr(): string {
  return businessToday();
}

/**
 * Valida os filtros contra o escopo do usuário.
 * Filtro fora do escopo (ou projeto de outra empresa) é ignorado, sem erro.
 */
async function sanitizeFilters(
  scope: ProjectScope,
  filters: Pick<CalendarEventFilters, "companyId" | "projectId">,
): Promise<{ companyId?: string; projectId?: string }> {
  let companyId = filters.companyId || undefined;
  if (companyId && scope && !scope.companyIds.includes(companyId)) {
    companyId = undefined;
  }

  let projectId = filters.projectId || undefined;
  if (projectId) {
    const [row] = await db
      .select({ companyId: projects.companyId })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    const inScope =
      row &&
      (!scope ||
        scope.companyIds.includes(row.companyId) ||
        scope.projectIds.includes(projectId));
    const sameCompany = !companyId || row?.companyId === companyId;
    if (!inScope || !sameCompany) projectId = undefined;
  }

  return { companyId, projectId };
}

/** Condições de escopo/filtro sobre a tabela de projetos (direta ou via join). */
function scopeConditions(
  scope: ProjectScope,
  companyId: string | undefined,
  projectId: string | undefined,
  projectIdColumn: typeof projects.id | typeof milestones.projectId | typeof tasks.projectId,
): SQL[] {
  const conditions: SQL[] = [];
  if (scope) {
    // Empresa atribuída OU projeto em que é membro
    conditions.push(
      or(
        inColumn(projects.companyId, scope.companyIds),
        inColumn(projects.id, scope.projectIds),
      )!,
    );
  }
  if (companyId) conditions.push(eq(projects.companyId, companyId));
  if (projectId) conditions.push(eq(projectIdColumn, projectId));
  return conditions;
}

/**
 * Eventos da agenda da equipe: vencimentos (projetos, etapas, tarefas,
 * cobranças) + reuniões e retornos de vendas, ordenados por data/hora.
 */
export async function getCalendarEvents(
  user: SessionUser,
  filters: CalendarEventFilters,
): Promise<CalendarEvent[]> {
  const [projectEvents, salesEvents, personalActions] = await Promise.all([
    getProjectCalendarEvents(user, filters),
    filters.projectId || filters.mineOnlyTasks ? [] : getSalesCalendarEvents(user, filters),
    filters.projectId || filters.mineOnlyTasks ? [] : listMyPersonalActions(user, filters),
  ]);
  const today = todayStr();
  const events = [
    ...projectEvents,
    ...salesEvents,
    ...personalActions.map((action): CalendarEvent => ({
      id: action.kind + "-" + action.id, type: action.kind, title: action.title,
      subtitle: action.context, date: action.dueDate, href: action.href, done: false,
      overdue: action.dueDate < today,
      statusName: action.nearExpiry ? "Verificar validade" : "Pendente",
    })),
  ];

  const typeOrder: Record<CalendarEventType, number> = {
    meeting: 0,
    followup: 1,
    project: 2,
    milestone: 3,
    task: 4,
    charge: 5,
    "meeting-action": 6,
    "quote-followup": 7,
  };
  // Filtro por tipo (a query é a mesma; filtrar aqui mantém as consultas paralelas)
  const typeFilter = filters.types?.length ? filters.types : null;
  const filtered = typeFilter
    ? events.filter((event) => typeFilter.includes(event.type))
    : events;
  filtered.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.time ?? "99").localeCompare(b.time ?? "99") ||
      typeOrder[a.type] - typeOrder[b.type] ||
      a.title.localeCompare(b.title, "pt-BR"),
  );
  return filtered;
}

/** Reuniões (não canceladas) e próximos contatos de oportunidades abertas. */
async function getSalesCalendarEvents(
  user: SessionUser,
  filters: CalendarEventFilters,
): Promise<CalendarEvent[]> {
  const [mScope, dScope] = await Promise.all([
    meetingScope(user),
    dealScope(user),
  ]);
  const today = todayStr();
  const localDate = (column: typeof meetings.startsAt | typeof deals.nextContactAt) =>
    sql<string>`to_char(${column} AT TIME ZONE ${BUSINESS_TZ}, 'YYYY-MM-DD')`;
  const localTime = (column: typeof meetings.startsAt | typeof deals.nextContactAt) =>
    sql<string>`to_char(${column} AT TIME ZONE ${BUSINESS_TZ}, 'HH24:MI')`;
  const inRange = (column: typeof meetings.startsAt | typeof deals.nextContactAt) =>
    sql`(${column} AT TIME ZONE ${BUSINESS_TZ})::date between ${filters.from}::date and ${filters.to}::date`;

  const [meetingRows, followUpRows] = await Promise.all([
    db
      .select({
        id: meetings.id,
        title: meetings.title,
        date: localDate(meetings.startsAt),
        time: localTime(meetings.startsAt),
        status: meetings.status,
        dealId: meetings.dealId,
        contactName: deals.contactName,
        companyName,
      })
      .from(meetings)
      .leftJoin(deals, eq(meetings.dealId, deals.id))
      .leftJoin(companies, eq(meetings.companyId, companies.id))
      .where(
        and(
          ne(meetings.status, "cancelada"),
          inRange(meetings.startsAt),
          mScope,
          filters.companyId ? eq(meetings.companyId, filters.companyId) : undefined,
        ),
      ),
    db
      .select({
        id: deals.id,
        title: deals.title,
        date: localDate(deals.nextContactAt),
        time: localTime(deals.nextContactAt),
        overdue: sql<boolean>`${deals.nextContactAt} < now()`,
        contactName: deals.contactName,
        contactCompany: deals.contactCompany,
        stageName: dealStages.name,
        stageColor: dealStages.color,
      })
      .from(deals)
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(
        and(
          hasTeamModule(user, "vendas") ? undefined : sql`false`,
          isNotNull(deals.nextContactAt),
          or(isNull(deals.stageId), eq(dealStages.isFinal, false)),
          inRange(deals.nextContactAt),
          dScope,
          filters.companyId ? eq(deals.companyId, filters.companyId) : undefined,
        ),
      ),
  ]);

  return [
    ...meetingRows.map((r): CalendarEvent => {
      const done = r.status === "realizada";
      return {
        id: r.id,
        date: r.date,
        time: r.time,
        type: "meeting",
        title: `${r.time} · ${r.title}`,
        subtitle: [r.contactName, r.companyName].filter(Boolean).join(" · ") || "Reunião",
        href: `/admin/agenda/reunioes/${r.id}`,
        done,
        overdue: false,
        statusName: done ? "Realizada" : r.date < today ? "Sem resultado" : "Agendada",
        statusColor: MEETING_EVENT_COLOR,
      };
    }),
    ...followUpRows.map(
      (r): CalendarEvent => ({
        id: `followup-${r.id}`,
        date: r.date,
        time: r.time,
        type: "followup",
        title: `${r.time} · Retornar: ${r.contactName}`,
        subtitle: [r.title, r.contactCompany].filter(Boolean).join(" · "),
        href: `/admin/vendas/${r.id}`,
        done: false,
        overdue: r.overdue,
        statusName: r.stageName ?? undefined,
        statusColor: r.stageColor ?? undefined,
      }),
    ),
  ];
}

/** Vencimentos (projetos, etapas, tarefas e cobranças) no intervalo visível. */
async function getProjectCalendarEvents(
  user: SessionUser,
  filters: CalendarEventFilters,
): Promise<CalendarEvent[]> {
  requireTeam(user);
  const scope = await visibleProjectScope(user);
  if (scope && scope.companyIds.length === 0 && scope.projectIds.length === 0) {
    return [];
  }

  const { companyId, projectId } = await sanitizeFilters(scope, filters);
  const today = todayStr();

  const [projectRows, milestoneRows, taskRows, chargeRows] = await Promise.all([
    filters.mineOnlyTasks ? [] : db
      .select({
        id: projects.id,
        title: projects.name,
        dueDate: projects.dueDate,
        priority: projects.priority,
        companyName: companyName,
        statusName: projectStatuses.name,
        statusColor: projectStatuses.color,
        statusIsFinal: projectStatuses.isFinal,
      })
      .from(projects)
      .innerJoin(companies, eq(projects.companyId, companies.id))
      .leftJoin(projectStatuses, eq(projects.statusId, projectStatuses.id))
      .where(
        and(
          hasTeamModule(user, "projetos") ? undefined : sql`false`,
          isNotNull(projects.dueDate),
          between(projects.dueDate, filters.from, filters.to),
          ...scopeConditions(scope, companyId, projectId, projects.id),
        ),
      ),
    filters.mineOnlyTasks ? [] : db
      .select({
        id: milestones.id,
        title: milestones.name,
        dueDate: milestones.dueDate,
        status: milestones.status,
        projectId: projects.id,
        projectName: projects.name,
        companyName: companyName,
      })
      .from(milestones)
      .innerJoin(projects, eq(milestones.projectId, projects.id))
      .innerJoin(companies, eq(projects.companyId, companies.id))
      .where(
        and(
          hasTeamModule(user, "projetos") ? undefined : sql`false`,
          isNotNull(milestones.dueDate),
          between(milestones.dueDate, filters.from, filters.to),
          ...scopeConditions(scope, companyId, projectId, milestones.projectId),
        ),
      ),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        dueDate: tasks.dueDate,
        priority: tasks.priority,
        projectId: projects.id,
        projectName: projects.name,
        companyName: companyName,
        statusName: taskStatuses.name,
        statusColor: taskStatuses.color,
        done: completedTaskCondition,
      })
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .innerJoin(companies, eq(projects.companyId, companies.id))
      .leftJoin(taskStatuses, eq(tasks.statusId, taskStatuses.id))
      .where(
        and(
          hasTeamModule(user, "tarefas") ? undefined : sql`false`,
          isNotNull(tasks.dueDate),
          between(tasks.dueDate, filters.from, filters.to),
          filters.mineOnlyTasks ? and(taskAssignedTo(user.id), openTaskCondition) : undefined,
          ...scopeConditions(scope, companyId, projectId, tasks.projectId),
        ),
      ),
    // Cobranças em aberto (pendentes/vencidas) — sem vínculo com projeto
    projectId || filters.mineOnlyTasks
      ? []
      : db
          .select({
            id: charges.id,
            title: charges.description,
            dueDate: charges.dueDate,
            valueCents: charges.valueCents,
            status: charges.status,
            companyName: companyName,
          })
          .from(charges)
          .innerJoin(companies, eq(charges.companyId, companies.id))
          .where(
            and(
              hasTeamModule(user, "financeiro") ? undefined : sql`false`,
              inArray(charges.status, ["pending", "overdue"]),
              between(charges.dueDate, filters.from, filters.to),
              scope ? inColumn(charges.companyId, scope.companyIds) : undefined,
              companyId ? eq(charges.companyId, companyId) : undefined,
            ),
          ),
  ]);

  const milestoneStatusColors: Record<string, string> = {
    aguardando_cliente: "#d97706",
    em_revisao: "#8b5cf6",
    pendente: "#9ca3af",
    em_andamento: "#38bdf8",
    concluida: "var(--green)",
  };

  const events: CalendarEvent[] = [
    ...projectRows.map((r): CalendarEvent => {
      const done = r.statusIsFinal === true;
      const date = r.dueDate!;
      return {
        id: r.id,
        date,
        type: "project",
        title: r.title,
        subtitle: r.companyName,
        href: `/admin/projetos/${r.id}`,
        done,
        overdue: !done && date < today,
        priority: r.priority,
        statusName: r.statusName ?? undefined,
        statusColor: r.statusColor ?? undefined,
      };
    }),
    ...milestoneRows.map((r): CalendarEvent => {
      const done = r.status === "concluida";
      const date = r.dueDate!;
      return {
        id: r.id,
        date,
        type: "milestone",
        title: r.title,
        subtitle: `${r.projectName} · ${r.companyName}`,
        href: `/admin/projetos/${r.projectId}?tab=etapas`,
        done,
        overdue: !done && date < today,
        statusName: milestoneStatusLabels[r.status],
        statusColor: milestoneStatusColors[r.status],
      };
    }),
    ...taskRows.map((r): CalendarEvent => {
      const done = r.done;
      const date = r.dueDate!;
      return {
        id: r.id,
        date,
        type: "task",
        title: r.title,
        subtitle: `${r.projectName} · ${r.companyName}`,
        href: `/admin/tarefas/${r.id}`,
        done,
        overdue: !done && date < today,
        priority: r.priority,
        statusName: r.statusName ?? undefined,
        statusColor: r.statusColor ?? undefined,
      };
    }),
    ...chargeRows.map((r): CalendarEvent => {
      const date = r.dueDate;
      return {
        id: r.id,
        date,
        type: "charge",
        title: r.title,
        subtitle: `${r.companyName} · ${formatCurrency(r.valueCents)}`,
        href: "/admin/financeiro",
        done: false,
        overdue: date < today,
        statusName: chargeStatusLabels[r.status],
        statusColor: CHARGE_EVENT_COLOR,
      };
    }),
  ];

  return events;
}

/** Contagens de vencimentos não concluídos (escopo do usuário, sem filtros). */
export async function getCalendarSummary(
  user: SessionUser,
  filters: Pick<CalendarEventFilters, "mineOnlyTasks" | "companyId" | "projectId" | "types"> = {},
): Promise<CalendarSummary> {
  requireTeam(user);
  const scope = await visibleProjectScope(user);
  const today = todayStr();
  const tomorrow = format(addDays(parseISO(today), 1), "yyyy-MM-dd");
  const limit7 = format(addDays(parseISO(today), 7), "yyyy-MM-dd");
  const limit30 = format(addDays(parseISO(today), 30), "yyyy-MM-dd");

  function summarize(rows: { dueDate: string | null }[]): CalendarSummary {
    const summary = { vencidos: 0, hoje: 0, proximos7: 0, proximos30: 0 };
    for (const { dueDate } of rows) {
      if (!dueDate) continue;
      if (dueDate < today) summary.vencidos += 1;
      if (dueDate === today) summary.hoje += 1;
      if (dueDate >= tomorrow && dueDate <= limit7) summary.proximos7 += 1;
      if (dueDate >= tomorrow && dueDate <= limit30) summary.proximos30 += 1;
    }
    return summary;
  }

  const personalActions = filters.projectId || filters.mineOnlyTasks ? [] :
    await listMyPersonalActions(user, { ...filters, to: limit30 });
  const personalOnly = Boolean(filters.types?.length) &&
    filters.types?.every(type => type === "meeting-action" || type === "quote-followup");
  if (personalOnly || (scope && scope.companyIds.length === 0 && scope.projectIds.length === 0)) {
    return summarize(personalActions);
  }

  // Não concluído: status final (projeto/tarefa) ou etapa concluída
  const projectNotDone = or(
    isNull(projectStatuses.isFinal),
    eq(projectStatuses.isFinal, false),
  );

  const scopeCondition = scope
    ? [
        or(
          inColumn(projects.companyId, scope.companyIds),
          inColumn(projects.id, scope.projectIds),
        )!,
      ]
    : [];

  const personalScope = filters.mineOnlyTasks ? await sanitizeFilters(scope, filters) : undefined;
  const [projectRows, milestoneRows, taskRows, chargeRows] = await Promise.all([
    filters.mineOnlyTasks ? [] : db
      .select({ dueDate: projects.dueDate })
      .from(projects)
      .leftJoin(projectStatuses, eq(projects.statusId, projectStatuses.id))
      .where(
        and(
          hasTeamModule(user, "projetos") ? undefined : sql`false`,
          isNotNull(projects.dueDate),
          lte(projects.dueDate, limit30),
          projectNotDone,
          ...scopeCondition,
        ),
      ),
    filters.mineOnlyTasks ? [] : db
      .select({ dueDate: milestones.dueDate })
      .from(milestones)
      .innerJoin(projects, eq(milestones.projectId, projects.id))
      .where(
        and(
          hasTeamModule(user, "projetos") ? undefined : sql`false`,
          isNotNull(milestones.dueDate),
          lte(milestones.dueDate, limit30),
          ne(milestones.status, "concluida"),
          ...scopeCondition,
        ),
      ),
    db
      .select({ dueDate: tasks.dueDate })
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .leftJoin(taskStatuses, eq(tasks.statusId, taskStatuses.id))
      .where(
        and(
          hasTeamModule(user, "tarefas") ? undefined : sql`false`,
          isNotNull(tasks.dueDate),
          lte(tasks.dueDate, limit30),
          openTaskCondition,
          filters.mineOnlyTasks ? taskAssignedTo(user.id) : undefined,
          ...scopeConditions(scope, personalScope?.companyId, personalScope?.projectId, tasks.projectId),
        ),
      ),
    filters.mineOnlyTasks ? [] : db
      .select({ dueDate: charges.dueDate })
      .from(charges)
      .where(
        and(
          hasTeamModule(user, "financeiro") ? undefined : sql`false`,
              inArray(charges.status, ["pending", "overdue"]),
          lte(charges.dueDate, limit30),
          ...(scope ? [inColumn(charges.companyId, scope.companyIds)] : []),
        ),
      ),
  ]);

  return summarize([...projectRows, ...milestoneRows, ...taskRows, ...chargeRows, ...personalActions]);
}

/** Opções dos filtros Empresa/Projeto dentro do escopo, ordenadas por nome. */
export async function getCalendarFilterOptions(
  user: SessionUser,
): Promise<CalendarFilterOptions> {
  requireTeam(user);
  const scope = await visibleProjectScope(user);
  if (scope && scope.companyIds.length === 0 && scope.projectIds.length === 0) {
    return { companies: [], projects: [] };
  }

  const [companyRows, projectRows] = await Promise.all([
    db
      .select({ id: companies.id, name: companyName })
      .from(companies)
      .where(scope ? inColumn(companies.id, scope.companyIds) : undefined)
      .orderBy(asc(companies.razaoSocial)),
    hasTeamModule(user, "projetos") || hasTeamModule(user, "tarefas") ? db
      .select({
        id: projects.id,
        name: projects.name,
        companyId: projects.companyId,
        companyName: companyName,
      })
      .from(projects)
      .innerJoin(companies, eq(projects.companyId, companies.id))
      .where(
        scope
          ? or(
              inColumn(projects.companyId, scope.companyIds),
              inColumn(projects.id, scope.projectIds),
            )
          : undefined,
      )
      .orderBy(asc(projects.name)) : [],
  ]);

  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, "pt-BR");
  return {
    companies: companyRows.sort(byName),
    projects: projectRows.sort(byName),
  };
}

import { hasTeamModule } from "@/lib/access/team-modules";
import { addMonths, format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, or, sql,
  type SQL,
} from "drizzle-orm";

import {
  inColumn, requireTeam, visibleProjectScope, type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { SQL_TODAY } from "@/lib/db/business-date";
import { charges, companies, demands, projects, tasks, taskStatuses, type Demand, type Task } from "@/lib/db/schema";
import { chargePortfolioCondition, demandQueueCondition, firstResponseDeadline, firstResponseOrder, openTaskCondition } from "@/lib/queries/operational-filters";
import { businessToday, daysUntilDate } from "@/lib/utils/format";

export type RevenueMonth = {
  key: string;
  label: string;
  cents: number;
};

type DashboardFinance = {
  receivableCents: number;
  receivableCount: number;
  overdueCents: number;
  overdueCount: number;
  upcomingCents: number;
  upcomingCount: number;
  receivedMonthCents: number;
  revenueByMonth: RevenueMonth[];
};

export type DemandQueueItem = {
  id: string;
  title: string;
  companyName: string;
  priority: Demand["priority"];
  responseDue: Date;
  overdue: boolean;
  href: string;
};

export type TaskQueueItem = {
  id: string;
  title: string;
  projectName: string;
  priority: Task["priority"];
  dueDate: string;
  daysLeft: number;
  href: string;
};

export type AdminDashboardData = {
  overdueTaskCount: number;
  openDemandCount: number;
  awaitingResponseCount: number;
  demandQueue: DemandQueueItem[];
  taskQueue: TaskQueueItem[];
  finance: DashboardFinance | null;
};

const QUEUE_LIMIT = 6;

async function getDemandWork(companyFilter: SQL | undefined) {
  const open = and(companyFilter, demandQueueCondition("abertas"));
  const [[summary], rows] = await Promise.all([
    db.select({
      openDemandCount: count(),
      awaitingResponseCount: sql`count(*) filter (where ${demands.firstResponseAt} is null)`.mapWith(Number),
    }).from(demands).where(open),
    db.select({
      id: demands.id,
      title: demands.title,
      companyName: sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
      priority: demands.priority,
      responseDue: firstResponseDeadline.mapWith(demands.createdAt),
      overdue: sql<boolean>`${firstResponseDeadline} <= now()`,
    }).from(demands)
      .innerJoin(companies, eq(companies.id, demands.companyId))
      .where(and(open, isNull(demands.firstResponseAt)))
      // Primeiro os prazos estourados; dentro de cada grupo, o prazo mais próximo.
      .orderBy(...firstResponseOrder)
      .limit(QUEUE_LIMIT),
  ]);

  return {
    ...summary,
    demandQueue: rows.map((row) => ({ ...row, href: `/admin/demandas/${row.id}` })),
  };
}

async function getTaskWork(projectFilter: SQL | undefined) {
  const open = and(projectFilter, openTaskCondition, isNotNull(tasks.dueDate));
  const [[summary], rows] = await Promise.all([
    db.select({ overdueTaskCount: count() })
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .leftJoin(taskStatuses, eq(tasks.statusId, taskStatuses.id))
      .where(and(open, lt(tasks.dueDate, SQL_TODAY))),
    db.select({
      id: tasks.id,
      title: tasks.title,
      projectName: projects.name,
      priority: tasks.priority,
      dueDate: tasks.dueDate,
    }).from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .leftJoin(taskStatuses, eq(tasks.statusId, taskStatuses.id))
      .where(open)
      .orderBy(asc(tasks.dueDate), desc(tasks.priority), asc(tasks.id))
      .limit(QUEUE_LIMIT),
  ]);

  return {
    ...summary,
    taskQueue: rows.map((row) => ({
      ...row,
      dueDate: row.dueDate!,
      daysLeft: daysUntilDate(row.dueDate!),
      href: `/admin/tarefas/${row.id}`,
    })),
  };
}

async function getFinance(companyFilter: SQL | undefined): Promise<DashboardFinance> {
  // O mês de referência e os limites de busca usam o mesmo calendário de Brasília.
  const current = parseISO(`${businessToday().slice(0, 7)}-01`);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(current, i - 5));
  const from = format(months[0], "yyyy-MM-dd");
  const to = format(addMonths(current, 1), "yyyy-MM-dd");
  const paidMonth = sql<string>`to_char(${charges.paidAt} at time zone 'America/Sao_Paulo', 'YYYY-MM')`;
  const late = chargePortfolioCondition("vencidas");

  const [[balance], receipts] = await Promise.all([
    db.select({
      receivableCents: sql`coalesce(sum(${charges.valueCents}), 0)`.mapWith(Number),
      receivableCount: count(),
      overdueCents: sql`coalesce(sum(${charges.valueCents}) filter (where ${late}), 0)`.mapWith(Number),
      overdueCount: sql`count(*) filter (where ${late})`.mapWith(Number),
    }).from(charges).where(and(companyFilter, chargePortfolioCondition("abertas"))),
    db.select({
      key: paidMonth,
      cents: sql`sum(${charges.valueCents})`.mapWith(Number),
    }).from(charges)
      .where(and(
        companyFilter,
        inArray(charges.status, ["received", "confirmed"]),
        sql`${charges.paidAt} >= (${from}::date::timestamp at time zone 'America/Sao_Paulo')`,
        sql`${charges.paidAt} < (${to}::date::timestamp at time zone 'America/Sao_Paulo')`,
      ))
      .groupBy(paidMonth),
  ]);

  const values = new Map(receipts.map((row) => [row.key, row.cents]));
  const revenueByMonth = months.map((month) => {
    const key = format(month, "yyyy-MM");
    return {
      key,
      label: format(month, "MMM", { locale: ptBR }).replace(".", ""),
      cents: values.get(key) ?? 0,
    };
  });

  return {
    ...balance,
    upcomingCents: balance.receivableCents - balance.overdueCents,
    upcomingCount: balance.receivableCount - balance.overdueCount,
    receivedMonthCents: revenueByMonth[revenueByMonth.length - 1].cents,
    revenueByMonth,
  };
}

/** A equipe consulta demandas e cobranças das empresas atribuídas, e tarefas também dos projetos em que participa. */
export async function getAdminDashboard(user: SessionUser): Promise<AdminDashboardData> {
  requireTeam(user);
  const scope = await visibleProjectScope(user);
  const projectFilter = scope
    ? or(inColumn(projects.companyId, scope.companyIds), inColumn(projects.id, scope.projectIds))
    : undefined;
  const hasCompanies = !scope || scope.companyIds.length > 0;
  const hasProjects = hasCompanies || Boolean(scope?.projectIds.length);

  const [work, support, finance] = await Promise.all([
    hasProjects && hasTeamModule(user, "tarefas") ? getTaskWork(projectFilter) : { overdueTaskCount: 0, taskQueue: [] },
    hasCompanies && hasTeamModule(user, "demandas")
      ? getDemandWork(scope ? inColumn(demands.companyId, scope.companyIds) : undefined)
      : { openDemandCount: 0, awaitingResponseCount: 0, demandQueue: [] },
    hasCompanies && hasTeamModule(user, "financeiro") ? getFinance(scope ? inColumn(charges.companyId, scope.companyIds) : undefined) : null,
  ]);

  return { ...work, ...support, finance };
}

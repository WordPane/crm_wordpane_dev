import { and, asc, between, eq, ilike, inArray, isNull, lt, not, or, sql, type SQL } from "drizzle-orm";

import {
  assertProjectAccess,
  requireTeam,
  visibleProjectScope,
  type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import {
  SQL_THIS_MONTH_END,
  SQL_THIS_WEEK_END,
  SQL_TODAY,
} from "@/lib/db/business-date";
import {
  companies,
  milestones,
  projects,
  taskChecklistItems,
  taskDependencies,
  tasks,
  taskStatuses,
  timeEntries,
  users,
  type Task,
  type TaskChecklistItem,
} from "@/lib/db/schema";
import type { StatusInfo } from "@/lib/queries/projects";

export type TaskListItem = {
  id: string;
  title: string;
  priority: Task["priority"];
  dueDate: string | null;
  completedAt: Date | null;
  projectId: string;
  projectName: string;
  companyId: string;
  companyName: string;
  status: StatusInfo | null;
  ownerId: string | null;
  ownerName: string | null;
  blockedByCount: number;
  /** Subtarefas concluídas / total. */
  checklistDone: number;
  checklistTotal: number;
  /** Minutos registrados (lançamentos finalizados). */
  trackedMinutes: number;
};

/** Filtro de prazo dos cards de resumo: semana atual, mês atual ou vencidas. */
export type TaskDueFilter = "semana" | "mes" | "vencidas";

export type TaskListFilters = {
  statusId?: string;
  priority?: Task["priority"];
  projectId?: string;
  hideCompleted?: boolean;
  unassigned?: boolean;
  /** Filtro de prazo — sempre restrito a tarefas abertas. */
  due?: TaskDueFilter;
  /** Busca por título ou descrição da tarefa. */
  search?: string;
  /** Quadro: concluídas só dos últimos N dias (abertas sempre aparecem). */
  recentDoneDays?: number;
};

/** Lista global de tarefas (escopo de projetos visíveis: empresa atribuída ou membro). */
export async function listTasks(
  user: SessionUser,
  filters: TaskListFilters = {},
): Promise<TaskListItem[]> {
  requireTeam(user);
  const scope = await visibleProjectScope(user);
  if (scope && scope.companyIds.length === 0 && scope.projectIds.length === 0) {
    return [];
  }

  const conditions: SQL[] = [];
  if (scope) {
    // Empresa atribuída OU membro do projeto
    const scopeConditions: SQL[] = [];
    if (scope.companyIds.length > 0) {
      scopeConditions.push(inArray(projects.companyId, scope.companyIds));
    }
    if (scope.projectIds.length > 0) {
      scopeConditions.push(inArray(projects.id, scope.projectIds));
    }
    if (scopeConditions.length > 0) conditions.push(or(...scopeConditions)!);
  }
  if (filters.statusId) conditions.push(eq(tasks.statusId, filters.statusId));
  if (filters.priority) conditions.push(eq(tasks.priority, filters.priority));
  if (filters.projectId) conditions.push(eq(tasks.projectId, filters.projectId));
  if (filters.unassigned) conditions.push(isNull(tasks.ownerId));
  if (filters.hideCompleted) conditions.push(isNull(tasks.completedAt));
  if (filters.recentDoneDays) {
    conditions.push(
      or(
        isNull(tasks.completedAt),
        sql`${tasks.completedAt} >= now() - make_interval(days => ${filters.recentDoneDays})`,
      )!,
    );
  }
  if (filters.due === "semana") {
    conditions.push(
      isNull(tasks.completedAt),
      between(tasks.dueDate, SQL_TODAY, SQL_THIS_WEEK_END),
    );
  } else if (filters.due === "mes") {
    conditions.push(
      isNull(tasks.completedAt),
      between(tasks.dueDate, SQL_TODAY, SQL_THIS_MONTH_END),
    );
  } else if (filters.due === "vencidas") {
    conditions.push(isNull(tasks.completedAt), lt(tasks.dueDate, SQL_TODAY));
  }

  const q = filters.search?.trim();
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      or(
        ilike(tasks.title, pattern),
        ilike(tasks.description, pattern),
      )!,
    );
  }

  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      priority: tasks.priority,
      dueDate: tasks.dueDate,
      completedAt: tasks.completedAt,
      projectId: projects.id,
      projectName: projects.name,
      companyId: companies.id,
      companyName: sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
      statusId: taskStatuses.id,
      statusName: taskStatuses.name,
      statusColor: taskStatuses.color,
      statusIsFinal: taskStatuses.isFinal,
      ownerId: tasks.ownerId,
      ownerName: users.name,
      checklistDone: sql<number>`(
        select count(*) filter (where ${taskChecklistItems.done})::int
        from ${taskChecklistItems} where ${taskChecklistItems.taskId} = ${tasks.id}
      )`,
      checklistTotal: sql<number>`(
        select count(*)::int
        from ${taskChecklistItems} where ${taskChecklistItems.taskId} = ${tasks.id}
      )`,
      trackedMinutes: sql<number>`(
        select coalesce(sum(${timeEntries.minutes}), 0)::int
        from ${timeEntries}
        where ${timeEntries.taskId} = ${tasks.id} and ${timeEntries.endedAt} is not null
      )`,
      blockedByCount: sql<number>`(
        select count(*)::int
        from ${taskDependencies}
        inner join ${tasks} as dep_tasks on ${taskDependencies.dependsOnTaskId} = dep_tasks.id
        where ${taskDependencies.taskId} = ${tasks.id} and dep_tasks.completed_at is null
      )`,
    })
    .from(tasks)
    .innerJoin(projects, eq(tasks.projectId, projects.id))
    .innerJoin(companies, eq(projects.companyId, companies.id))
    .leftJoin(taskStatuses, eq(tasks.statusId, taskStatuses.id))
    .leftJoin(users, eq(tasks.ownerId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    // Vencimento mais próximo primeiro; sem prazo vai para o fim (NULLS LAST no ASC)
    .orderBy(asc(tasks.dueDate), asc(tasks.createdAt));

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    priority: r.priority,
    dueDate: r.dueDate,
    completedAt: r.completedAt,
    projectId: r.projectId,
    projectName: r.projectName,
    companyId: r.companyId,
    companyName: r.companyName,
    status: r.statusId
      ? {
          id: r.statusId,
          name: r.statusName!,
          color: r.statusColor!,
          isFinal: r.statusIsFinal!,
        }
      : null,
    ownerId: r.ownerId,
    ownerName: r.ownerName,
    blockedByCount: r.blockedByCount,
    checklistDone: r.checklistDone,
    checklistTotal: r.checklistTotal,
    trackedMinutes: r.trackedMinutes,
  }));
}

// ─────────────────────────── Resumo ───────────────────────────

export type TaskSummary = {
  /** Tarefas não concluídas. */
  open: number;
  /** Abertas com prazo entre hoje e o domingo desta semana. */
  dueThisWeek: number;
  /** Abertas com prazo entre hoje e o fim deste mês. */
  dueThisMonth: number;
  /** Abertas com prazo já passado. */
  overdue: number;
};

/** Contadores do topo da página de tarefas — escopo visível, ignora os filtros da listagem. */
export async function getTaskSummary(user: SessionUser): Promise<TaskSummary> {
  requireTeam(user);
  const scope = await visibleProjectScope(user);
  if (scope && scope.companyIds.length === 0 && scope.projectIds.length === 0) {
    return { open: 0, dueThisWeek: 0, dueThisMonth: 0, overdue: 0 };
  }

  const conditions: SQL[] = [];
  if (scope) {
    // Empresa atribuída OU membro do projeto (mesmo escopo de listTasks)
    const scopeConditions: SQL[] = [];
    if (scope.companyIds.length > 0) {
      scopeConditions.push(inArray(projects.companyId, scope.companyIds));
    }
    if (scope.projectIds.length > 0) {
      scopeConditions.push(inArray(projects.id, scope.projectIds));
    }
    if (scopeConditions.length > 0) conditions.push(or(...scopeConditions)!);
  }

  const [row] = await db
    .select({
      open: sql<number>`count(*) filter (where ${tasks.completedAt} is null)::int`,
      dueThisWeek: sql<number>`count(*) filter (where ${tasks.completedAt} is null and ${tasks.dueDate} between ${SQL_TODAY} and ${SQL_THIS_WEEK_END})::int`,
      dueThisMonth: sql<number>`count(*) filter (where ${tasks.completedAt} is null and ${tasks.dueDate} between ${SQL_TODAY} and ${SQL_THIS_MONTH_END})::int`,
      overdue: sql<number>`count(*) filter (where ${tasks.completedAt} is null and ${tasks.dueDate} < ${SQL_TODAY})::int`,
    })
    .from(tasks)
    .innerJoin(projects, eq(tasks.projectId, projects.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined);

  return row;
}

// ─────────────────────────── Detalhe ───────────────────────────

export type TaskDetail = {
  task: Task;
  project: { id: string; name: string };
  company: { id: string; name: string };
  milestone: { id: string; name: string } | null;
  status: StatusInfo | null;
  owner: { id: string; name: string } | null;
  creator: { id: string; name: string } | null;
  checklist: TaskChecklistItem[];
};

/** Tarefa completa — lança ForbiddenError quando fora do escopo. */
export async function getTask(
  user: SessionUser,
  id: string,
): Promise<TaskDetail | null> {
  requireTeam(user);

  const [row] = await db
    .select({ task: tasks, project: projects, company: companies })
    .from(tasks)
    .innerJoin(projects, eq(tasks.projectId, projects.id))
    .innerJoin(companies, eq(projects.companyId, companies.id))
    .where(eq(tasks.id, id))
    .limit(1);

  if (!row) return null;
  await assertProjectAccess(user, row.project);

  const [statusRow, ownerRow, creatorRow, milestoneRow, checklist] =
    await Promise.all([
      row.task.statusId
        ? db
            .select({
              id: taskStatuses.id,
              name: taskStatuses.name,
              color: taskStatuses.color,
              isFinal: taskStatuses.isFinal,
            })
            .from(taskStatuses)
            .where(eq(taskStatuses.id, row.task.statusId))
            .limit(1)
        : Promise.resolve([]),
      row.task.ownerId
        ? db
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(eq(users.id, row.task.ownerId))
            .limit(1)
        : Promise.resolve([]),
      row.task.createdBy
        ? db
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(eq(users.id, row.task.createdBy))
            .limit(1)
        : Promise.resolve([]),
      row.task.milestoneId
        ? db
            .select({ id: milestones.id, name: milestones.name })
            .from(milestones)
            .where(eq(milestones.id, row.task.milestoneId))
            .limit(1)
        : Promise.resolve([]),
      db
        .select()
        .from(taskChecklistItems)
        .where(eq(taskChecklistItems.taskId, id))
        .orderBy(asc(taskChecklistItems.position), asc(taskChecklistItems.createdAt)),
    ]);

  return {
    task: row.task,
    project: { id: row.project.id, name: row.project.name },
    company: {
      id: row.company.id,
      name: row.company.nomeFantasia || row.company.razaoSocial,
    },
    milestone: milestoneRow[0] ?? null,
    status: statusRow[0] ?? null,
    owner: ownerRow[0] ?? null,
    creator: creatorRow[0] ?? null,
    checklist,
  };
}

/** Status de tarefa ativos (selects de formulário/filtro). */
export async function listActiveTaskStatuses(
  user: SessionUser,
): Promise<StatusInfo[]> {
  requireTeam(user);
  return db
    .select({
      id: taskStatuses.id,
      name: taskStatuses.name,
      color: taskStatuses.color,
      isFinal: taskStatuses.isFinal,
    })
    .from(taskStatuses)
    .where(eq(taskStatuses.active, true))
    .orderBy(asc(taskStatuses.position), asc(taskStatuses.name));
}

/** Etapas de um projeto (para o seletor de etapa da tarefa). */
export async function listProjectMilestonesForTask(
  user: SessionUser,
  projectId: string,
): Promise<{ id: string; name: string }[]> {
  requireTeam(user);
  const [project] = await db
    .select({ id: projects.id, companyId: projects.companyId })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!project) return [];
  await assertProjectAccess(user, project);
  return db
    .select({ id: milestones.id, name: milestones.name })
    .from(milestones)
    .where(eq(milestones.projectId, projectId))
    .orderBy(asc(milestones.position), asc(milestones.name));
}

/** Tarefas das quais `taskId` depende. */
export async function listTaskDependencies(taskId: string) {
  return db
    .select({
      id: tasks.id,
      title: tasks.title,
      completedAt: tasks.completedAt,
    })
    .from(taskDependencies)
    .innerJoin(tasks, eq(taskDependencies.dependsOnTaskId, tasks.id))
    .where(eq(taskDependencies.taskId, taskId));
}

/** Tarefas que dependem de `taskId`. */
export async function listTaskDependents(taskId: string) {
  return db
    .select({
      id: tasks.id,
      title: tasks.title,
      completedAt: tasks.completedAt,
    })
    .from(taskDependencies)
    .innerJoin(tasks, eq(taskDependencies.taskId, tasks.id))
    .where(eq(taskDependencies.dependsOnTaskId, taskId));
}

/** Dependências não concluídas que bloqueiam `taskId`. */
export async function getBlockingTasks(taskId: string) {
  return db
    .select({
      id: tasks.id,
      title: tasks.title,
    })
    .from(taskDependencies)
    .innerJoin(tasks, eq(taskDependencies.dependsOnTaskId, tasks.id))
    .where(
      and(eq(taskDependencies.taskId, taskId), isNull(tasks.completedAt))!,
    );
}

/** Tarefas do mesmo projeto disponíveis para serem dependências de `taskId`. */
export async function listProjectTasksForDependencies(
  projectId: string,
  taskId: string,
) {
  const existing = await db
    .select({ dependsOnTaskId: taskDependencies.dependsOnTaskId })
    .from(taskDependencies)
    .where(eq(taskDependencies.taskId, taskId));

  const excludedIds = new Set(existing.map((d) => d.dependsOnTaskId));
  excludedIds.add(taskId);

  return db
    .select({
      id: tasks.id,
      title: tasks.title,
      completedAt: tasks.completedAt,
    })
    .from(tasks)
    .where(
      and(
        eq(tasks.projectId, projectId),
        excludedIds.size > 0 ? not(inArray(tasks.id, Array.from(excludedIds))) : undefined,
      )!,
    )
    .orderBy(asc(tasks.title));
}

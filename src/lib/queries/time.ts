import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";

import {
  assertProjectAccess,
  requireTeam,
  inColumn,
  visibleProjectScope,
  type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { charges, projects, tasks, timeEntries, users } from "@/lib/db/schema";

export type RunningTimer = {
  id: string;
  startedAt: Date;
  projectId: string;
  projectName: string;
  taskId: string | null;
  taskTitle: string | null;
};

/** Cronômetro em andamento da pessoa (no máximo um). */
export async function getRunningTimer(user: SessionUser): Promise<RunningTimer | null> {
  const scope = await visibleProjectScope(user);
  const [row] = await db
    .select({
      id: timeEntries.id,
      startedAt: timeEntries.startedAt,
      projectId: projects.id,
      projectName: projects.name,
      taskId: tasks.id,
      taskTitle: tasks.title,
    })
    .from(timeEntries)
    .innerJoin(projects, eq(timeEntries.projectId, projects.id))
    .leftJoin(tasks, eq(timeEntries.taskId, tasks.id))
    .where(and(eq(timeEntries.userId, user.id), isNull(timeEntries.endedAt),
      scope ? or(inColumn(projects.companyId, scope.companyIds), inColumn(projects.id, scope.projectIds)) : undefined))
    .limit(1);
  return row ?? null;
}

export type TimeEntryItem = {
  id: string;
  startedAt: Date;
  endedAt: Date | null;
  minutes: number;
  note: string | null;
  billable: boolean;
  userId: string;
  userName: string;
  taskId: string | null;
  taskTitle: string | null;
  chargeId: string | null;
  chargeStatus: string | null;
};

const entryColumns = {
  id: timeEntries.id,
  startedAt: timeEntries.startedAt,
  endedAt: timeEntries.endedAt,
  minutes: timeEntries.minutes,
  note: timeEntries.note,
  billable: timeEntries.billable,
  userId: timeEntries.userId,
  userName: users.name,
  taskId: tasks.id,
  taskTitle: tasks.title,
  chargeId: timeEntries.chargeId,
  chargeStatus: charges.status,
};

/** Lançamentos da tarefa (mais recentes primeiro). */
export async function listTaskTimeEntries(
  user: SessionUser,
  taskId: string,
): Promise<TimeEntryItem[]> {
  requireTeam(user);
  return db
    .select(entryColumns)
    .from(timeEntries)
    .innerJoin(users, eq(timeEntries.userId, users.id))
    .leftJoin(tasks, eq(timeEntries.taskId, tasks.id))
    .leftJoin(charges, eq(timeEntries.chargeId, charges.id))
    .where(eq(timeEntries.taskId, taskId))
    .orderBy(desc(timeEntries.startedAt));
}

export type ProjectTimeSummary = {
  totalMinutes: number;
  billableMinutes: number;
  /** Faturáveis, finalizadas e ainda sem cobrança. */
  unbilledMinutes: number;
  billedMinutes: number;
};

/** Lançamentos e totais do projeto. */
export async function getProjectTime(
  user: SessionUser,
  projectId: string,
): Promise<{
  entries: TimeEntryItem[];
  summary: ProjectTimeSummary;
  hourlyRateCents: number | null;
}> {
  requireTeam(user);
  const [project] = await db
    .select({
      id: projects.id,
      companyId: projects.companyId,
      hourlyRateCents: projects.hourlyRateCents,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!project) {
    return {
      entries: [],
      summary: { totalMinutes: 0, billableMinutes: 0, unbilledMinutes: 0, billedMinutes: 0 },
      hourlyRateCents: null,
    };
  }
  await assertProjectAccess(user, project);

  const entries = await db
    .select(entryColumns)
    .from(timeEntries)
    .innerJoin(users, eq(timeEntries.userId, users.id))
    .leftJoin(tasks, eq(timeEntries.taskId, tasks.id))
    .leftJoin(charges, eq(timeEntries.chargeId, charges.id))
    .where(eq(timeEntries.projectId, projectId))
    .orderBy(desc(timeEntries.startedAt))
    .limit(1000);

  const summary: ProjectTimeSummary = {
    totalMinutes: 0,
    billableMinutes: 0,
    unbilledMinutes: 0,
    billedMinutes: 0,
  };
  for (const e of entries) {
    if (!e.endedAt) continue;
    summary.totalMinutes += e.minutes;
    if (!e.billable) continue;
    summary.billableMinutes += e.minutes;
    if (e.chargeId) summary.billedMinutes += e.minutes;
    else summary.unbilledMinutes += e.minutes;
  }

  return { entries, summary, hourlyRateCents: project.hourlyRateCents };
}

/** Minutos registrados (finalizados) por tarefa. */
export async function minutesByTask(taskIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (taskIds.length === 0) return map;
  const rows = await db
    .select({
      taskId: timeEntries.taskId,
      minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int`,
    })
    .from(timeEntries)
    .where(inArray(timeEntries.taskId, taskIds))
    .groupBy(timeEntries.taskId);
  for (const r of rows) if (r.taskId) map.set(r.taskId, r.minutes);
  return map;
}

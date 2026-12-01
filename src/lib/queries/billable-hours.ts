import { and, asc, count, eq, isNotNull, isNull, min, sql } from "drizzle-orm";
import { inColumn, visibleCompanyIds, type SessionUser } from "@/lib/access/permissions";
import { requireTeamModule } from "@/lib/access/module-guard";
import { hasTeamModule } from "@/lib/access/team-modules";
import { db } from "@/lib/db";
import { companies, projects, timeEntries, users } from "@/lib/db/schema";

export const unbilledTime = and(eq(timeEntries.billable, true), isNotNull(timeEntries.endedAt), isNull(timeEntries.chargeId));
const totalMinutes = sql<number>`coalesce(sum(${timeEntries.minutes}), 0)`.mapWith(Number);
const companyName = sql<string>`coalesce(nullif(${companies.nomeFantasia}, ''), ${companies.razaoSocial})`;

export async function financialTimeScope(user: SessionUser) {
  requireTeamModule(user, "financeiro");
  const ids = await visibleCompanyIds(user);
  return ids === null ? undefined : inColumn(projects.companyId, ids);
}

export async function getPendingBillableMinutes(user: SessionUser) {
  if (!hasTeamModule(user, "financeiro")) return 0;
  const [row] = await db.select({ minutes: totalMinutes }).from(timeEntries)
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(and(unbilledTime, await financialTimeScope(user)));
  return row.minutes;
}

export async function getBillableHoursPreview(user: SessionUser) {
  return db.select({
    projectId: projects.id, projectName: projects.name, companyId: companies.id, companyName,
    hourlyRateCents: projects.hourlyRateCents, minutes: totalMinutes, entryCount: count(),
    oldestEndedAt: min(timeEntries.endedAt),
  }).from(timeEntries).innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .innerJoin(companies, eq(companies.id, projects.companyId))
    .where(and(unbilledTime, await financialTimeScope(user)))
    .groupBy(companies.id, projects.id).orderBy(asc(companyName), asc(companies.id), asc(projects.name), asc(projects.id));
}

export async function getBillingPreviewEntries(user: SessionUser, projectId: string) {
  return db.select({ id: timeEntries.id, date: timeEntries.startedAt, minutes: timeEntries.minutes, person: users.name })
    .from(timeEntries).innerJoin(projects, eq(projects.id, timeEntries.projectId)).innerJoin(users, eq(users.id, timeEntries.userId))
    .where(and(unbilledTime, eq(projects.id, projectId), await financialTimeScope(user)))
    .orderBy(asc(timeEntries.startedAt), asc(timeEntries.id));
}

import { and, asc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { charges, companies, projects, timeEntries } from "@/lib/db/schema";
import { financialTimeScope, unbilledTime } from "@/lib/queries/billable-hours";
import type { SessionUser } from "@/lib/access/permissions";

const companyName = sql<string>`coalesce(nullif(${companies.nomeFantasia}, ''), ${companies.razaoSocial})`;

export async function getHoursReport(user: SessionUser, filters: { from: string; to: string; companyId?: string }) {
  const scope = await financialTimeScope(user);
  const [options, rows] = await Promise.all([
    db.selectDistinct({ id: companies.id, name: companyName })
      .from(companies).innerJoin(projects, eq(projects.companyId, companies.id))
      .where(scope).orderBy(asc(companyName), asc(companies.id)),
    db.select({
      projectId: projects.id,
      projectName: projects.name,
      companyId: companies.id,
      companyName,
      worked: sql<number>`sum(${timeEntries.minutes})`.mapWith(Number),
      billable: sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where ${timeEntries.billable}), 0)`.mapWith(Number),
      pending: sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where ${unbilledTime}), 0)`.mapWith(Number),
      billed: sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where ${timeEntries.billable}
        and ${charges.asaasPaymentId} is not null
        and ${inArray(charges.status, ["pending", "confirmed", "received", "overdue"])}), 0)`.mapWith(Number),
      courtesy: sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where not ${timeEntries.billable}), 0)`.mapWith(Number),
    }).from(timeEntries)
      .innerJoin(projects, eq(projects.id, timeEntries.projectId))
      .innerJoin(companies, eq(companies.id, projects.companyId))
      .leftJoin(charges, eq(charges.id, timeEntries.chargeId))
      .where(and(scope, isNotNull(timeEntries.endedAt),
        gte(timeEntries.startedAt, sql`${filters.from}::date::timestamp at time zone 'America/Sao_Paulo'`),
        lt(timeEntries.startedAt, sql`(${filters.to}::date + 1)::timestamp at time zone 'America/Sao_Paulo'`),
        filters.companyId ? eq(companies.id, filters.companyId) : undefined,
      )).groupBy(companies.id, projects.id)
      .orderBy(asc(companyName), asc(companies.id), asc(projects.name), asc(projects.id)),
  ]);
  return { rows, options };
}

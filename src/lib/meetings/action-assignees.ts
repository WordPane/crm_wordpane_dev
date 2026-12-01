import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { companyInPortfolio } from "@/lib/access/company-portfolio";
import { db, type DB } from "@/lib/db";
import { deals, meetings, users } from "@/lib/db/schema";

/** Aplica o escopo da reunião a cada candidato, sem ampliar sua carteira ao atribuir. */
export function eligibleMeetingAssignees(meetingId: string, connection: Pick<DB, "select"> = db) {
  const meetingCompany = companyInPortfolio(users.id, users.companyAccessMode, meetings.companyId);
  const dealCompany = companyInPortfolio(users.id, users.companyAccessMode, deals.companyId);
  const relationship = or(eq(users.id, meetings.ownerId), eq(users.id, meetings.createdBy),
    eq(users.id, deals.ownerId), eq(users.id, deals.createdBy),
    and(isNotNull(meetings.companyId), meetingCompany), and(isNotNull(deals.companyId), dealCompany));
  return connection.select({ id: users.id, name: users.name }).from(users)
    .innerJoin(meetings, eq(meetings.id, meetingId)).leftJoin(deals, eq(deals.id, meetings.dealId))
    .where(and(eq(users.status, "active"), isNull(users.deletedAt), inArray(users.role, ["admin", "super_admin"]),
      or(eq(users.role, "super_admin"), and(
        or(isNull(users.allowedModules), sql`'agenda' = any(${users.allowedModules})`), relationship,
        or(eq(users.companyAccessMode, "legacy"), and(
          or(isNull(meetings.companyId), meetingCompany), or(isNull(deals.companyId), dealCompany),
        )),
      )),
    )).orderBy(asc(users.name), asc(users.id));
}

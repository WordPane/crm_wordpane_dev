import { and, asc, count, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";

import { companyInPortfolio } from "@/lib/access/company-portfolio";
import { assertCompanyAccess, visibleCompanyIds, type SessionUser } from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { db } from "@/lib/db";
import { companies, quoteFollowupEntries, quotes, users } from "@/lib/db/schema";
import { businessToday } from "@/lib/utils/format";

const sentDay = sql`(coalesce(${quotes.sentAt}, ${quotes.createdAt}) at time zone 'America/Sao_Paulo')::date`;
// Quinta e sexta atravessam o fim de semana. Um envio no sábado conta segunda e terça.
const twoBusinessDays = sql`${sentDay} + case extract(isodow from ${sentDay}) when 4 then 4 when 5 then 4 when 6 then 3 else 2 end`;
const due = sql<string>`coalesce(${quotes.followupOn}, greatest(${sentDay}, least(${twoBusinessDays}, ${quotes.validUntil} - 1)))`;
export const quoteFollowupOwner = sql<string>`(select u.id from users u where u.status = 'active' and u.deleted_at is null and
  (u.role = 'super_admin' or (u.role = 'admin' and (u.allowed_modules is null or 'orcamentos' = any(u.allowed_modules)) and
    ${companyInPortfolio(sql`u.id`, sql`u.company_access_mode`, quotes.companyId)}))
  order by case when u.id = ${quotes.followupOwnerId} then 0 when u.id = ${quotes.createdBy} then 1
    when u.role = 'super_admin' then 2 else 3 end, u.created_at, u.id limit 1)`;

async function myScope(user: SessionUser) {
  const scope = await visibleCompanyIds(user);
  return and(eq(quotes.status, "sent"), eq(quoteFollowupOwner, user.id), scope ? inArray(quotes.companyId, scope) : undefined);
}

export async function listMyQuoteFollowups(
  user: SessionUser, filters: { from?: string; to?: string; companyId?: string; limit?: number } = {},
) {
  if (!hasTeamModule(user, "orcamentos")) return [];
  const query = db.select({
    id: quotes.id, quoteId: quotes.id, title: quotes.title, number: quotes.number, companyId: quotes.companyId,
    companyName: sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
    dueDate: sql<string>`(${due})::text`, validUntil: quotes.validUntil,
    nearExpiry: sql<boolean>`coalesce(${quotes.validUntil} <= ${businessToday()}::date + 1, false)`,
  }).from(quotes).innerJoin(companies, eq(quotes.companyId, companies.id)).where(and(
    await myScope(user), filters.from ? gte(due, filters.from) : undefined, filters.to ? lte(due, filters.to) : undefined,
    filters.companyId ? eq(quotes.companyId, filters.companyId) : undefined,
  )).orderBy(asc(due), asc(quotes.validUntil), asc(quotes.id));
  return filters.limit === undefined ? await query : await query.limit(filters.limit);
}

export async function countMyOverdueQuoteFollowups(user: SessionUser) {
  if (!hasTeamModule(user, "orcamentos")) return 0;
  const [row] = await db.select({ n: count() }).from(quotes).where(and(await myScope(user), lt(due, businessToday())));
  return row.n;
}

export async function getQuoteFollowup(user: SessionUser, quoteId: string, companyId: string) {
  if (!hasTeamModule(user, "orcamentos")) return null;
  await assertCompanyAccess(user, companyId);
  const [record] = await db.select({
    dueDate: sql<string>`(${due})::text`, ownerId: users.id, ownerName: users.name,
  }).from(quotes).leftJoin(users, eq(users.id, quoteFollowupOwner)).where(and(eq(quotes.id, quoteId), eq(quotes.companyId, companyId)));
  if (!record) return null;
  const history = await db.select({
    id: quoteFollowupEntries.id, note: quoteFollowupEntries.note, dueDate: quoteFollowupEntries.dueDate,
    at: quoteFollowupEntries.createdAt, actor: users.name,
  }).from(quoteFollowupEntries).leftJoin(users, eq(users.id, quoteFollowupEntries.actorId))
    .where(eq(quoteFollowupEntries.quoteId, quoteId)).orderBy(desc(quoteFollowupEntries.createdAt), desc(quoteFollowupEntries.id));
  return { ...record, history };
}

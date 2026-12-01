import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import {
  ForbiddenError,
  getAssignedCompanyIds,
  requireTeam,
  type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import {
  companies,
  dealStages,
  deals,
  meetings,
  users,
  type Meeting,
} from "@/lib/db/schema";

/**
 * Reuniões: super admin vê todas; admin vê as que são dele (responsável
 * ou criador), as das empresas atribuídas e as das oportunidades dele.
 */
export async function meetingScope(user: SessionUser): Promise<SQL | undefined> {
  requireTeam(user);
  if (user.role === "super_admin") return undefined;
  const companyIds = await getAssignedCompanyIds(user.id);
  const conditions: SQL[] = [
    eq(meetings.ownerId, user.id),
    eq(meetings.createdBy, user.id),
    eq(deals.ownerId, user.id),
    eq(deals.createdBy, user.id),
  ];
  if (companyIds.length > 0) {
    conditions.push(inArray(meetings.companyId, companyIds));
    conditions.push(inArray(deals.companyId, companyIds));
  }
  return or(...conditions);
}

export async function assertMeetingAccess(
  user: SessionUser,
  meetingId: string,
): Promise<void> {
  const scope = await meetingScope(user);
  const [row] = await db
    .select({ id: meetings.id })
    .from(meetings)
    .leftJoin(deals, eq(meetings.dealId, deals.id))
    .where(scope ? and(eq(meetings.id, meetingId), scope) : eq(meetings.id, meetingId))
    .limit(1);
  if (!row) throw new ForbiddenError();
}

export type MeetingItem = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  status: Meeting["status"];
  notes: string | null;
  outcome: string | null;
  guestEmail: string | null;
  ownerId: string | null;
  ownerName: string | null;
  dealId: string | null;
  dealTitle: string | null;
  contactName: string | null;
  companyId: string | null;
  companyName: string | null;
};

const companyName = sql<string | null>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`;

function baseSelect() {
  return db
    .select({
      id: meetings.id,
      title: meetings.title,
      startsAt: meetings.startsAt,
      endsAt: meetings.endsAt,
      location: meetings.location,
      status: meetings.status,
      notes: meetings.notes,
      outcome: meetings.outcome,
      guestEmail: meetings.guestEmail,
      ownerId: meetings.ownerId,
      ownerName: users.name,
      dealId: meetings.dealId,
      dealTitle: deals.title,
      contactName: deals.contactName,
      companyId: meetings.companyId,
      companyName,
    })
    .from(meetings)
    .leftJoin(deals, eq(meetings.dealId, deals.id))
    .leftJoin(companies, eq(meetings.companyId, companies.id))
    .leftJoin(users, eq(meetings.ownerId, users.id));
}

/** Reuniões de uma oportunidade (próximas primeiro, depois as passadas). */
export async function listDealMeetings(dealId: string): Promise<MeetingItem[]> {
  return baseSelect()
    .where(eq(meetings.dealId, dealId))
    .orderBy(desc(meetings.startsAt));
}

/** Reuniões num intervalo (agenda). */
export async function listMeetingsInRange(
  user: SessionUser,
  from: Date,
  to: Date,
): Promise<MeetingItem[]> {
  const scope = await meetingScope(user);
  const range = and(gte(meetings.startsAt, from), lte(meetings.startsAt, to))!;
  return baseSelect()
    .where(scope ? and(range, scope) : range)
    .orderBy(asc(meetings.startsAt));
}

export async function getMeeting(
  user: SessionUser,
  meetingId: string,
): Promise<MeetingItem | null> {
  const scope = await meetingScope(user);
  const [row] = await baseSelect()
    .where(scope ? and(eq(meetings.id, meetingId), scope) : eq(meetings.id, meetingId))
    .limit(1);
  return row ?? null;
}

export type SalesTodayItem = {
  kind: "meeting" | "followup";
  id: string;
  href: string;
  title: string;
  subtitle: string;
  at: Date;
  overdue: boolean;
};

/**
 * "Seu dia de vendas": reuniões de hoje e retornos de hoje/atrasados
 * do próprio usuário (responsável), em ordem de horário.
 */
export async function getSalesToday(user: SessionUser): Promise<SalesTodayItem[]> {
  requireTeam(user);
  const tz = "America/Sao_Paulo";
  const today = sql`(now() AT TIME ZONE ${tz})::date`;

  const [meetingRows, followUpRows] = await Promise.all([
    db
      .select({
        id: meetings.id,
        title: meetings.title,
        startsAt: meetings.startsAt,
        dealId: meetings.dealId,
        contactName: deals.contactName,
      })
      .from(meetings)
      .leftJoin(deals, eq(meetings.dealId, deals.id))
      .where(
        and(
          eq(meetings.ownerId, user.id),
          eq(meetings.status, "agendada"),
          sql`(${meetings.startsAt} AT TIME ZONE ${tz})::date = ${today}`,
        ),
      ),
    db
      .select({
        id: deals.id,
        title: deals.title,
        contactName: deals.contactName,
        nextContactAt: deals.nextContactAt,
      })
      .from(deals)
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(
        and(
          eq(deals.ownerId, user.id),
          or(isNull(deals.stageId), eq(dealStages.isFinal, false)),
          sql`(${deals.nextContactAt} AT TIME ZONE ${tz})::date <= ${today}`,
        ),
      )
      .orderBy(desc(deals.nextContactAt), asc(deals.id))
      .limit(30),
  ]);

  const now = Date.now();
  return [
    ...meetingRows.map(
      (m): SalesTodayItem => ({
        kind: "meeting",
        id: m.id,
        href: m.dealId ? `/admin/vendas/${m.dealId}` : "/admin/agenda",
        title: m.title,
        subtitle: m.contactName ?? "Reunião",
        at: m.startsAt,
        overdue: false,
      }),
    ),
    ...followUpRows.map(
      (d): SalesTodayItem => ({
        kind: "followup",
        id: d.id,
        href: `/admin/vendas/${d.id}`,
        title: `Retornar: ${d.contactName}`,
        subtitle: d.title,
        at: d.nextContactAt!,
        overdue: d.nextContactAt!.getTime() < now,
      }),
    ),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}

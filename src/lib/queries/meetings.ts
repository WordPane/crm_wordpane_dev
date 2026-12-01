import { hasTeamModule } from "@/lib/access/team-modules";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";

import {
  ForbiddenError,
  requireTeam,
  type SessionUser,
} from "@/lib/access/permissions";
import { meetingScope } from "@/lib/access/meeting-scope";
import { dealScope } from "@/lib/queries/deals";
import { db } from "@/lib/db";
import {
  companies,
  dealStages,
  deals,
  meetings,
  meetingActions,
  meetingActionAssignees,
  users,
  type Meeting,
} from "@/lib/db/schema";

export { meetingScope } from "@/lib/access/meeting-scope";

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

export type MeetingActionItem = {
  id: string;
  title: string;
  dueDate: string;
  revision: number;
  done: boolean;
  assignees: { id: string; name: string }[];
};

export type MeetingItem = {
  actions: MeetingActionItem[];
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  googleManaged: boolean;
  googleOrganizerRemoved: boolean;
  googleMeetUrl: string | null;
  googleInvite: boolean;
  emailInvite: boolean;
  googleSyncPending: boolean;
  status: Meeting["status"];
  notes: string | null;
  outcome: string | null;
  guestEmail: string | null;
  guestEmails: string[];
  ownerId: string | null;
  ownerName: string | null;
  dealId: string | null;
  dealTitle: string | null;
  contactName: string | null;
  companyId: string | null;
  companyName: string | null;
};

const companyName = sql<string | null>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`;

// Durante uma implantação gradual, a versão anterior ainda pode criar uma reunião com guest_email.
export const storedMeetingGuests = sql<string[]>`case
  when cardinality(${meetings.guestEmails}) > 0 then ${meetings.guestEmails}
  else array_remove(array[nullif(lower(btrim(${meetings.guestEmail})), '')], null)
end`;

function baseSelect() {
  return db
    .select({
      id: meetings.id,
      title: meetings.title,
      startsAt: meetings.startsAt,
      endsAt: meetings.endsAt,
      location: meetings.location,
      googleOrganizerRemoved: sql<boolean>`(${meetings.googleAccountSub} is not null and not exists (
        select 1 from ${users} where ${users.id} = ${meetings.googleOrganizerId} and ${users.deletedAt} is null
      ))`,
      googleManaged: sql<boolean>`${meetings.googleAccountSub} is not null`,
      googleMeetUrl: meetings.googleMeetUrl,
      googleSyncPending: meetings.googleSyncPending,
      googleInvite: meetings.googleInvite,
      emailInvite: meetings.emailInvite,
      status: meetings.status,
      notes: meetings.notes,
      outcome: meetings.outcome,
      guestEmail: meetings.guestEmail,
      guestEmails: storedMeetingGuests,
      actions: sql<MeetingActionItem[]>`coalesce((select jsonb_agg(jsonb_build_object(
        'id', ${meetingActions.id}, 'title', ${meetingActions.title}, 'dueDate', ${meetingActions.dueDate},
        'revision', ${meetingActions.revision}, 'done', ${meetingActions.completedAt} is not null,
        'assignees', coalesce((select jsonb_agg(jsonb_build_object('id', ${users.id}, 'name', ${users.name}) order by ${users.name}, ${users.id})
          from ${meetingActionAssignees} join ${users} on ${users.id} = ${meetingActionAssignees.userId}
          where ${meetingActionAssignees.actionId} = ${meetingActions.id}), '[]'::jsonb))
        order by ${meetingActions.dueDate}, ${meetingActions.title}, ${meetingActions.id})
        from ${meetingActions} where ${meetingActions.meetingId} = ${meetings.id}), '[]'::jsonb)`,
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
export async function listDealMeetings(user: SessionUser, dealId: string): Promise<MeetingItem[]> {
  return baseSelect()
    .where(and(eq(meetings.dealId, dealId), await meetingScope(user)))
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

  const [visibleMeetings, visibleDeals] = await Promise.all([meetingScope(user), dealScope(user)]);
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
          visibleMeetings,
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
          hasTeamModule(user, "vendas") ? undefined : sql`false`,
          eq(deals.ownerId, user.id),
          visibleDeals,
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
        href: `/admin/agenda/reunioes/${m.id}`,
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

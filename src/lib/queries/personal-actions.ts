import { and, asc, count, eq, gte, isNotNull, isNull, lte, notExists, sql } from "drizzle-orm";

import { meetingScope } from "@/lib/access/meeting-scope";
import { requireTeam, type SessionUser } from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { db } from "@/lib/db";
import { companies, deals, meetingActionAssignees, meetingActions, meetings } from "@/lib/db/schema";
import { listMyQuoteFollowups } from "@/lib/queries/quote-followups";

export type PersonalActionType = "meeting-action" | "quote-followup";
export type PersonalAction = {
  id: string;
  kind: PersonalActionType;
  title: string;
  context: string;
  dueDate: string;
  href: string;
  nearExpiry?: boolean;
};

type Filters = { from?: string; to?: string; companyId?: string; types?: readonly string[] };

async function listMyMeetingActions(user: SessionUser, filters: Filters) {
  const scope = await meetingScope(user);
  return db.select({
    id: meetingActions.id,
    title: meetingActions.title,
    dueDate: meetingActions.dueDate,
    meetingId: meetings.id,
    meetingTitle: meetings.title,
    companyName: sql<string | null>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
  }).from(meetingActionAssignees)
    .innerJoin(meetingActions, eq(meetingActions.id, meetingActionAssignees.actionId))
    .innerJoin(meetings, eq(meetings.id, meetingActions.meetingId))
    .leftJoin(deals, eq(deals.id, meetings.dealId))
    .leftJoin(companies, eq(companies.id, meetings.companyId))
    .where(and(
      eq(meetingActionAssignees.userId, user.id), eq(meetings.status, "realizada"),
      isNull(meetingActions.completedAt), scope,
      filters.from ? gte(meetingActions.dueDate, filters.from) : undefined,
      filters.to ? lte(meetingActions.dueDate, filters.to) : undefined,
      filters.companyId ? eq(meetings.companyId, filters.companyId) : undefined,
    )).orderBy(asc(meetingActions.dueDate), asc(meetingActions.id));
}

export async function countMyMeetingsWithoutActions(user: SessionUser) {
  requireTeam(user);
  if (!hasTeamModule(user, "agenda")) return 0;
  const scope = await meetingScope(user);
  const [row] = await db.select({ total: count() }).from(meetings)
    .leftJoin(deals, eq(deals.id, meetings.dealId))
    .where(and(
      eq(meetings.status, "realizada"), isNotNull(meetings.dealId),
      eq(meetings.ownerId, user.id), scope,
      notExists(db.select({ id: meetingActions.id }).from(meetingActions)
        .where(eq(meetingActions.meetingId, meetings.id))),
    ));
  return row.total;
}

export async function listMyPersonalActions(user: SessionUser, filters: Filters = {}): Promise<PersonalAction[]> {
  requireTeam(user);
  const includes = (type: PersonalActionType) => !filters.types?.length || filters.types.includes(type);
  const [actions, followups] = await Promise.all([
    hasTeamModule(user, "agenda") && includes("meeting-action") ? listMyMeetingActions(user, filters) : [],
    hasTeamModule(user, "orcamentos") && includes("quote-followup") ? listMyQuoteFollowups(user, filters) : [],
  ]);
  const items: PersonalAction[] = [
    ...actions.map(action => ({
      id: action.id, kind: "meeting-action" as const, title: action.title, dueDate: action.dueDate,
      context: [action.meetingTitle, action.companyName].filter(Boolean).join(" · "),
      href: `/admin/agenda/reunioes/${action.meetingId}#acao-${action.id}`,
    })),
    ...followups.map(quote => ({
      id: quote.quoteId, kind: "quote-followup" as const, title: quote.title, dueDate: quote.dueDate,
      context: quote.companyName, nearExpiry: quote.nearExpiry,
      href: `/admin/orcamentos/${quote.quoteId}#retorno`,
    })),
  ];
  return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title, "pt-BR") || a.id.localeCompare(b.id));
}

"use server";

import { and, eq, inArray, isNull, gt, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  assertCompanyAccess,
  ForbiddenError,
  requireUser,
  type SessionUser,
} from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { requireTeamModule } from "@/lib/access/module-guard";
import { CalendarError, linkedAccount } from "@/lib/meetings/google-account";
import { removeGoogleEvent, syncGoogleMeeting } from "@/lib/meetings/google-events";
import { sendMeetingInvites } from "@/lib/meetings/email-invites";
import { meetingGuestEmails } from "@/lib/meetings/guests";
import { logActivity } from "@/lib/activities";
import { db } from "@/lib/db";
import { eligibleMeetingAssignees } from "@/lib/meetings/action-assignees";
import { deals, meetingActions, meetingActionAssignees, meetings, users, type Meeting } from "@/lib/db/schema";
import { assertDealAccess } from "@/lib/queries/deals";
import { assertMeetingAccess } from "@/lib/queries/meetings";
import { formatDateTime } from "@/lib/utils/format";
import {
  meetingFormSchema,
  meetingOutcomeSchema,
  meetingActionSchema,
  meetingStatusLabels,
  type MeetingFormValues,
} from "@/lib/validations/deal";
import {
  actionError,
  nullIfEmpty,
  type ActionResult,
} from "@/server/actions/utils";

function revalidateMeetings(dealId: string | null) {
  revalidatePath("/admin/agenda");
  revalidatePath("/admin/agenda/reunioes/[id]", "page");
  revalidatePath("/portal/agenda");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/vendas");
  if (dealId) revalidatePath(`/admin/vendas/${dealId}`);
}

/** Resolve a empresa (da oportunidade, se houver) e valida o acesso. */
async function resolveLinks(
  user: SessionUser,
  data: MeetingFormValues,
  existing?: { dealId: string | null; companyId: string | null },
) {
  let companyId = data.companyId || null;
  const dealId = data.dealId || null;
  const keepDeal = !!existing?.dealId && !hasTeamModule(user, "vendas");
  if (keepDeal && (dealId !== existing.dealId || companyId !== existing.companyId)) {
    throw new ForbiddenError("Somente quem tem acesso a Vendas pode alterar o vínculo desta reunião.");
  }
  if (dealId && !keepDeal) {
    requireTeamModule(user, "vendas");
    await assertDealAccess(user, dealId);
    const [deal] = await db
      .select({ companyId: deals.companyId })
      .from(deals)
      .where(eq(deals.id, dealId))
      .limit(1);
    if (companyId && deal?.companyId && companyId !== deal.companyId) {
      throw new CalendarError("A empresa precisa corresponder à oportunidade.");
    }
    companyId = deal?.companyId ?? companyId;

  }
  // O acesso à reunião original e às exclusões de cliente já foi conferido em assertMeetingAccess.
  if (companyId && !keepDeal) await assertCompanyAccess(user, companyId);
  if (data.ownerId && data.ownerId !== user.id) {
    const [owner] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, data.ownerId),
      inArray(users.role, ["super_admin", "admin"]), eq(users.status, "active")));
    if (!owner) throw new CalendarError("Escolha um responsável ativo da equipe.");
  }
  return { dealId, companyId };
}

function formGuests(data: MeetingFormValues, previous?: Meeting): string[] {
  if (data.guestEmails !== undefined) return meetingGuestEmails({ guestEmails: data.guestEmails });
  const previousGuests = previous ? meetingGuestEmails(previous) : [];
  if (data.guestEmail === undefined) return previousGuests;
  // A versão antiga do formulário edita apenas o primeiro convidado.
  return meetingGuestEmails({ guestEmails: [data.guestEmail, ...previousGuests.slice(1)] });
}

export async function createMeeting(
  input: unknown,
): Promise<ActionResult & { warning?: string }> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    const data = meetingFormSchema.parse(input);
    const { dealId, companyId } = await resolveLinks(user, data);
    const account = data.googleMeet ? await linkedAccount(user.id) : null;
    if (data.googleMeet && (!account || user.impersonatedBy)) {
      return { error: "Conecte sua própria conta Google na Agenda para gerar um Meet." };
    }
    const startsAt = new Date(data.startsAt);
    const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000);

    const guestEmails = formGuests(data);
    const invite = data.sendInvite && guestEmails.length > 0;
    const created = await db.transaction(async tx => {
      const [created] = await tx.insert(meetings).values({
        id: data.requestId, title: data.title, dealId, companyId, startsAt, endsAt,
        location: account ? null : nullIfEmpty(data.location), notes: nullIfEmpty(data.notes),
        ownerId: data.ownerId || user.id, guestEmails, guestEmail: guestEmails[0] ?? null,
        createdBy: user.id, googleOrganizerId: account ? user.id : null, googleAccountSub: account?.subject,
        googleRevision: account ? 1 : 0, googleSyncPending: !!account, googleInvite: !!account && invite, emailInvite: !account && invite,
      }).onConflictDoNothing({ target: meetings.id }).returning();

      if (created && dealId) {
        await tx.update(deals).set({ nextContactAt: startsAt, followUpRemindedAt: null, updatedAt: new Date() })
          .where(and(eq(deals.id, dealId), or(isNull(deals.nextContactAt), gt(deals.nextContactAt, startsAt))));
        await logActivity({
          actorId: user.id, companyId, entityType: "deal", entityId: dealId, action: "deal.meeting_scheduled",
          metadata: { title: data.title, when: formatDateTime(startsAt) },
        }, tx);
      }
      return created;
    });
    if (!created && data.requestId) {
      const [existing] = await db.select().from(meetings)
        .where(and(eq(meetings.id, data.requestId), eq(meetings.createdBy, user.id)));
      if (!existing) return { error: "Atualize a página e tente novamente." };
      await assertMeetingAccess(user, existing.id);
      const warning = await syncGoogleMeeting(existing.id);
      revalidateMeetings(existing.dealId);
      return { success: true, id: existing.id, ...(warning ? { warning } : {}) };
    }

    const warning = account
      ? await syncGoogleMeeting(created.id)
      : await sendMeetingInvites(created, { request: created.emailInvite ? guestEmails : [], sequence: created.googleRevision });

    revalidateMeetings(dealId);
    return { success: true, id: created.id, ...(warning ? { warning } : {}) };
  } catch (error) {
    return error instanceof CalendarError ? { error: error.message } : actionError(error);
  }
}

export async function updateMeeting(
  id: string,
  input: unknown,
): Promise<ActionResult & { warning?: string }> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    await assertMeetingAccess(user, id);
    const data = meetingFormSchema.parse(input);
    const startsAt = new Date(data.startsAt);
    const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000);

    const [previous] = await db.select().from(meetings).where(eq(meetings.id, id));
    if (!previous) return { error: "Reunião não encontrada." };
    const { dealId, companyId } = await resolveLinks(user, data, previous);
    if (previous.status !== "agendada" && (previous.googleAccountSub || data.googleMeet)) return { error: "Apenas reuniões agendadas podem ser sincronizadas com o Google." };
    const addingMeet = !!data.googleMeet && !previous.googleAccountSub;
    const account = addingMeet ? await linkedAccount(user.id) : null;
    if (addingMeet && (!account || user.impersonatedBy)) return { error: "Conecte sua própria conta Google na Agenda." };
    const managed = addingMeet || !!previous.googleAccountSub;
    const guestEmails = formGuests(data, previous);
    const invite = data.sendInvite && guestEmails.length > 0;
    const emailInvite = !managed && previous.status === "agendada" && invite;
    const formerGuests = previous.emailInvite ? meetingGuestEmails(previous) : [];
    const [updated] = await db.update(meetings).set({
      title: data.title, dealId, companyId, startsAt, endsAt, notes: nullIfEmpty(data.notes),
      location: managed ? null : nullIfEmpty(data.location), ownerId: data.ownerId || user.id,
      guestEmails, guestEmail: guestEmails[0] ?? null, emailInvite,
      reminderSentAt: null, updatedAt: new Date(),
      googleRevision: sql`${meetings.googleRevision} + 1`,
      ...(managed ? { googleSyncPending: true,
        googleInvite: invite, ...(account ? { googleOrganizerId: user.id, googleAccountSub: account.subject } : {}) } : {}),
    }).where(and(eq(meetings.id, id), eq(meetings.status, previous.status), eq(meetings.googleRevision, previous.googleRevision),
      sql`${meetings.dealId} is not distinct from ${previous.dealId}::uuid`,
      sql`${meetings.companyId} is not distinct from ${previous.companyId}::uuid`)).returning();
    if (!updated) return { error: "A reunião foi alterada. Atualize a ficha e tente novamente." };
    const googleWarning = managed ? await syncGoogleMeeting(id) : null;
    const request = emailInvite ? guestEmails : [];
    const emailWarning = updated.status === "agendada" ? await sendMeetingInvites(updated, {
      request, cancel: formerGuests.filter(email => !request.includes(email)),
      cancelMeeting: previous, sequence: updated.googleRevision,
    }) : null;
    const warning = [googleWarning, emailWarning].filter(Boolean).join(" ");

    revalidateMeetings(dealId);
    return { success: true, ...(warning ? { warning } : {}) };
  } catch (error) {
    return error instanceof CalendarError ? { error: error.message } : actionError(error);
  }
}

/** Conclui (realizada, com resumo) ou cancela a reunião. */
export async function setMeetingOutcome(
  id: string,
  input: unknown,
): Promise<ActionResult & { warning?: string }> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    await assertMeetingAccess(user, id);
    const data = meetingOutcomeSchema.parse(input);

    const { meeting, cancelEmails, calendarWarning } = await db.transaction(async tx => {
      const [current] = await tx.select().from(meetings).where(eq(meetings.id, id)).for("update");
      if (data.status === "realizada" && current?.status !== "agendada") {
        throw new CalendarError("A reunião já foi encerrada. Atualize a ficha para conferir o resultado.");
      }
      if (data.actions?.length && data.status !== "realizada") {
        throw new CalendarError("Registre próximos passos ao marcar a reunião como realizada.");
      }
      if (!current || (current.googleAccountSub && (current.status !== "agendada" || data.status === "agendada"))) {
        throw new CalendarError("Esta reunião não está disponível para conclusão ou cancelamento.");
      }
      const calendarWarning = data.status === "cancelada" ? await removeGoogleEvent(current, tx,
        user.role === "super_admin" && data.manualGoogleCancellation === true) : null;
      const cancelEmails = data.status === "cancelada" && current.status === "agendada" && current.emailInvite
        ? meetingGuestEmails(current) : [];
      const [updated] = await tx.update(meetings).set({
        status: data.status, outcome: nullIfEmpty(data.outcome), updatedAt: new Date(),
        ...(data.status === "cancelada" ? { googleMeetUrl: null, googleSyncPending: false, emailInvite: false } : {}),
        ...(cancelEmails.length ? { googleRevision: current.googleRevision + 1 } : {}),
      }).where(eq(meetings.id, id)).returning();
      if (data.actions?.length) {
        const eligible = new Set((await eligibleMeetingAssignees(id, tx)).map(person => person.id));
        for (const action of data.actions) {
          if (action.assigneeIds.some(userId => !eligible.has(userId))) {
            throw new CalendarError("Selecione responsáveis ativos com acesso à reunião e à Agenda.");
          }
          const [created] = await tx.insert(meetingActions).values({ meetingId: id, title: action.title, dueDate: action.dueDate }).returning({ id: meetingActions.id });
          await tx.insert(meetingActionAssignees).values(action.assigneeIds.map(userId => ({ actionId: created.id, userId })));
        }
      }
      if (updated.dealId && data.status !== "agendada") {
        if (data.status === "realizada") {
          await tx.update(deals).set({
            lastContactAt: new Date(), updatedAt: new Date(),
            nextContactAt: sql`case when ${deals.nextContactAt} = (select starts_at from meetings where id = ${id})
              then (select min(starts_at) from meetings where deal_id = ${updated.dealId} and status = 'agendada' and starts_at >= now())
              else ${deals.nextContactAt} end`,
          }).where(eq(deals.id, updated.dealId));
        }
        await logActivity({
          actorId: user.id, companyId: updated.companyId, entityType: "deal", entityId: updated.dealId,
          action: data.status === "realizada" ? "deal.meeting_done" : "deal.meeting_cancelled",
          metadata: { title: updated.title, status: meetingStatusLabels[data.status], ...(data.outcome ? { text: data.outcome } : {}) },
        }, tx);
      }
      return { meeting: updated, cancelEmails, calendarWarning };
    });

    const warning = calendarWarning ??
      await sendMeetingInvites(meeting, { cancel: cancelEmails, sequence: meeting.googleRevision });

    revalidateMeetings(meeting.dealId);
    return { success: true, ...(warning ? { warning } : {}) };
  } catch (error) {
    return error instanceof CalendarError ? { error: error.message } : actionError(error);
  }
}

export async function deleteMeeting(id: string, manualGoogleCancellation = false): Promise<ActionResult & { warning?: string }> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    await assertMeetingAccess(user, id);
    const result = await db.transaction(async tx => {
      const [row] = await tx.select().from(meetings).where(eq(meetings.id, id)).for("update");
      if (!row) return null;
      const warning = row.status === "agendada" ? await removeGoogleEvent(row, tx,
        user.role === "super_admin" && manualGoogleCancellation === true) : null;
      await tx.delete(meetings).where(eq(meetings.id, id));
      return { dealId: row.dealId, warning };
    });
    revalidateMeetings(result?.dealId ?? null);
    return { success: true, ...(result?.warning ? { warning: result.warning } : {}) };
  } catch (error) {
    return error instanceof CalendarError ? { error: error.message } : actionError(error);
  }
}

export async function retryMeetingSync(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    await assertMeetingAccess(user, id);
    const warning = await syncGoogleMeeting(id);
    revalidatePath("/admin/agenda");
    revalidatePath(`/admin/agenda/reunioes/${id}`);
    revalidatePath("/portal/agenda");
    revalidatePath("/admin/vendas/[id]", "page");
    return warning ? { error: warning } : { success: true };
  } catch (error) { return actionError(error); }
}


export async function getMeetingActionOptions(meetingId: string) {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    await assertMeetingAccess(user, meetingId);
    return { options: await eligibleMeetingAssignees(meetingId) };
  } catch (error) { return actionError(error); }
}

export async function saveMeetingAction(meetingId: string, id: string, revision: number | null, change: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    await assertMeetingAccess(user, meetingId);
    const data = change === "complete" ? null : meetingActionSchema.parse(change);
    await db.transaction(async tx => {
      const [meeting] = await tx.select({ status: meetings.status }).from(meetings).where(eq(meetings.id, meetingId)).for("share");
      if (meeting?.status !== "realizada") throw new CalendarError("A reunião precisa estar realizada.");
      if (revision === null && data) {
        const [row] = await tx.insert(meetingActions).values({ id, meetingId, title: data.title, dueDate: data.dueDate })
          .onConflictDoNothing().returning({ id: meetingActions.id });
        if (!row) {
          const [existing] = await tx.select({ id: meetingActions.id }).from(meetingActions)
            .where(and(eq(meetingActions.id, id), eq(meetingActions.meetingId, meetingId)));
          if (!existing) throw new CalendarError("Atualize a ficha e tente novamente.");
          return;
        }
      } else {
        if (revision === null) throw new CalendarError("Ação inválida.");
        const [updated] = await tx.update(meetingActions).set({
          ...(data ? { title: data.title, dueDate: data.dueDate } : { completedAt: new Date() }),
          revision: sql`${meetingActions.revision} + 1`,
        }).where(and(eq(meetingActions.id, id), eq(meetingActions.meetingId, meetingId),
          eq(meetingActions.revision, revision), isNull(meetingActions.completedAt))).returning({ id: meetingActions.id });
        if (!updated) throw new CalendarError("A ação já foi alterada. Atualize a ficha.");
      }
      if (data) {
        const eligible = new Set((await eligibleMeetingAssignees(meetingId, tx)).map(person => person.id));
        if (data.assigneeIds.some(userId => !eligible.has(userId))) {
          throw new CalendarError("Selecione responsáveis ativos com acesso à reunião e à Agenda.");
        }
        await tx.delete(meetingActionAssignees).where(eq(meetingActionAssignees.actionId, id));
        await tx.insert(meetingActionAssignees).values(data.assigneeIds.map(userId => ({ actionId: id, userId })));
      }
    });
    revalidateMeetings(null);
    revalidatePath("/admin/vendas/[id]", "page");
    return { success: true };
  } catch (error) { return error instanceof CalendarError ? { error: error.message } : actionError(error); }
}

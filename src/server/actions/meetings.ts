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
import { logActivity } from "@/lib/activities";
import { getBranding } from "@/lib/brand/settings";
import { db } from "@/lib/db";
import { deals, meetings, users } from "@/lib/db/schema";
import { sendEmail } from "@/lib/email/mailer";
import { getEmailSettings } from "@/lib/email/settings";
import { buildIcs } from "@/lib/meetings/calendar-links";
import { assertDealAccess } from "@/lib/queries/deals";
import { assertMeetingAccess } from "@/lib/queries/meetings";
import { formatDateTime } from "@/lib/utils/format";
import {
  meetingFormSchema,
  meetingOutcomeSchema,
  meetingStatusLabels,
  type MeetingFormValues,
} from "@/lib/validations/deal";
import {
  actionError,
  normalizeEmail,
  nullIfEmpty,
  type ActionResult,
} from "@/server/actions/utils";

function revalidateMeetings(dealId: string | null) {
  revalidatePath("/admin/agenda");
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

/** Envia (ou cancela) o convite .ics ao convidado externo — best-effort. */
async function sendInvite(
  meeting: {
    id: string;
    title: string;
    startsAt: Date;
    endsAt: Date;
    location: string | null;
    notes: string | null;
    guestEmail: string | null;
  },
  method: "REQUEST" | "CANCEL",
): Promise<string | null> {
  if (!meeting.guestEmail) return null;
  const [settings, brand] = await Promise.all([getEmailSettings(), getBranding()]);
  if (!settings) return "Convite não enviado: configure o SMTP em Configurações.";

  const ics = buildIcs(
    {
      id: meeting.id,
      title: meeting.title,
      startsAt: meeting.startsAt,
      endsAt: meeting.endsAt,
      location: meeting.location,
      description: meeting.notes,
    },
    {
      method,
      organizer: { name: brand.appName, email: settings.fromEmail },
      attendeeEmail: meeting.guestEmail,
      sequence: method === "CANCEL" ? 1 : 0,
    },
  );
  const when = formatDateTime(meeting.startsAt);
  const result = await sendEmail({
    to: meeting.guestEmail,
    subject:
      method === "CANCEL"
        ? `Reunião cancelada: ${meeting.title}`
        : `Convite: ${meeting.title} — ${when}`,
    title: method === "CANCEL" ? "Reunião cancelada" : "Você tem uma reunião agendada",
    intro:
      method === "CANCEL"
        ? `A reunião "${meeting.title}" marcada para ${when} foi cancelada.`
        : `Reservamos este horário para conversarmos. O convite está anexado — é só aceitar para adicionar à sua agenda.`,
    rows: [
      { label: "Assunto", value: meeting.title },
      { label: "Quando", value: when },
      ...(meeting.location ? [{ label: "Onde", value: meeting.location }] : []),
    ],
    icalEvent: { method, content: ics },
  });
  return result.ok ? null : `Convite não enviado: ${result.error}`;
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

    const created = await db.transaction(async tx => {
      const [created] = await tx.insert(meetings).values({
        id: data.requestId, title: data.title, dealId, companyId, startsAt, endsAt,
        location: account ? null : nullIfEmpty(data.location), notes: nullIfEmpty(data.notes),
        ownerId: data.ownerId || user.id, guestEmail: data.guestEmail ? normalizeEmail(data.guestEmail) : null,
        createdBy: user.id, googleOrganizerId: account ? user.id : null, googleAccountSub: account?.subject,
        googleRevision: account ? 1 : 0, googleSyncPending: !!account, googleInvite: !!account && data.sendInvite,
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

    const warning = account ? await syncGoogleMeeting(created.id) : data.sendInvite ? await sendInvite(created, "REQUEST") : null;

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
    const [updated] = await db.update(meetings).set({
      title: data.title, dealId, companyId, startsAt, endsAt, notes: nullIfEmpty(data.notes),
      location: managed ? null : nullIfEmpty(data.location), ownerId: data.ownerId || user.id,
      guestEmail: data.guestEmail ? normalizeEmail(data.guestEmail) : null,
      reminderSentAt: null, updatedAt: new Date(),
      ...(managed ? { googleRevision: sql`${meetings.googleRevision} + 1`, googleSyncPending: true,
        googleInvite: data.sendInvite, ...(account ? { googleOrganizerId: user.id, googleAccountSub: account.subject } : {}) } : {}),
    }).where(and(eq(meetings.id, id), eq(meetings.status, previous.status), eq(meetings.googleRevision, previous.googleRevision),
      sql`${meetings.dealId} is not distinct from ${previous.dealId}::uuid`,
      sql`${meetings.companyId} is not distinct from ${previous.companyId}::uuid`)).returning();
    if (!updated) return { error: "A reunião foi alterada. Atualize a ficha e tente novamente." };
    const warning = managed ? await syncGoogleMeeting(id) : data.sendInvite ? await sendInvite(updated, "REQUEST") : null;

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

    const { meeting, calendarWarning } = await db.transaction(async tx => {
      const [current] = await tx.select().from(meetings).where(eq(meetings.id, id)).for("update");
      if (!current || (current.googleAccountSub && (current.status !== "agendada" || data.status === "agendada"))) {
        throw new CalendarError("Esta reunião não está disponível para conclusão ou cancelamento.");
      }
      const calendarWarning = data.status === "cancelada" ? await removeGoogleEvent(current, tx,
        user.role === "super_admin" && data.manualGoogleCancellation === true) : null;
      const [updated] = await tx.update(meetings).set({
        status: data.status, outcome: nullIfEmpty(data.outcome), updatedAt: new Date(),
        ...(data.status === "cancelada" ? { googleMeetUrl: null, googleSyncPending: false } : {}),
      }).where(eq(meetings.id, id)).returning();
      return { meeting: updated, calendarWarning };
    });

    if (meeting.dealId && data.status !== "agendada") {
      if (data.status === "realizada") {
        await db
          .update(deals)
          .set({ lastContactAt: new Date(), updatedAt: new Date() })
          .where(eq(deals.id, meeting.dealId));
      }
      await logActivity({
        actorId: user.id,
        companyId: meeting.companyId,
        entityType: "deal",
        entityId: meeting.dealId,
        action:
          data.status === "realizada" ? "deal.meeting_done" : "deal.meeting_cancelled",
        metadata: {
          title: meeting.title,
          status: meetingStatusLabels[data.status],
          ...(data.outcome ? { text: data.outcome } : {}),
        },
      });
    }

    const warning = calendarWarning ??
      (data.status === "cancelada" && !meeting.googleAccountSub ? await sendInvite(meeting, "CANCEL") : null);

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
    revalidatePath("/admin/vendas/[id]", "page");
    return warning ? { error: warning } : { success: true };
  } catch (error) { return actionError(error); }
}

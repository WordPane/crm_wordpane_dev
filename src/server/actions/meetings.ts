"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  assertCompanyAccess,
  requireTeam,
  requireUser,
  type SessionUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { getBranding } from "@/lib/brand/settings";
import { db } from "@/lib/db";
import { deals, meetings } from "@/lib/db/schema";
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
async function resolveLinks(user: SessionUser, data: MeetingFormValues) {
  let companyId = data.companyId || null;
  const dealId = data.dealId || null;
  if (dealId) {
    await assertDealAccess(user, dealId);
    const [deal] = await db
      .select({ companyId: deals.companyId })
      .from(deals)
      .where(eq(deals.id, dealId))
      .limit(1);
    companyId = companyId ?? deal?.companyId ?? null;
  }
  if (companyId) await assertCompanyAccess(user, companyId);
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
    requireTeam(user);
    const data = meetingFormSchema.parse(input);
    const { dealId, companyId } = await resolveLinks(user, data);
    const startsAt = new Date(data.startsAt);
    const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000);

    const [created] = await db
      .insert(meetings)
      .values({
        title: data.title,
        dealId,
        companyId,
        startsAt,
        endsAt,
        location: nullIfEmpty(data.location),
        notes: nullIfEmpty(data.notes),
        ownerId: data.ownerId || user.id,
        guestEmail: data.guestEmail ? normalizeEmail(data.guestEmail) : null,
        createdBy: user.id,
      })
      .returning();

    if (dealId) {
      // A reunião vira o próximo contato se for antes do que já estava marcado
      const [deal] = await db
        .select({ nextContactAt: deals.nextContactAt })
        .from(deals)
        .where(eq(deals.id, dealId))
        .limit(1);
      if (!deal?.nextContactAt || deal.nextContactAt > startsAt) {
        await db
          .update(deals)
          .set({ nextContactAt: startsAt, followUpRemindedAt: null, updatedAt: new Date() })
          .where(eq(deals.id, dealId));
      }
      await logActivity({
        actorId: user.id,
        companyId,
        entityType: "deal",
        entityId: dealId,
        action: "deal.meeting_scheduled",
        metadata: { title: data.title, when: formatDateTime(startsAt) },
      });
    }

    const warning = data.sendInvite
      ? await sendInvite(created, "REQUEST")
      : null;

    revalidateMeetings(dealId);
    return { success: true, id: created.id, ...(warning ? { warning } : {}) };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateMeeting(
  id: string,
  input: unknown,
): Promise<ActionResult & { warning?: string }> {
  try {
    const user = await requireUser();
    await assertMeetingAccess(user, id);
    const data = meetingFormSchema.parse(input);
    const { dealId, companyId } = await resolveLinks(user, data);
    const startsAt = new Date(data.startsAt);
    const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000);

    const [updated] = await db
      .update(meetings)
      .set({
        title: data.title,
        dealId,
        companyId,
        startsAt,
        endsAt,
        location: nullIfEmpty(data.location),
        notes: nullIfEmpty(data.notes),
        ownerId: data.ownerId || user.id,
        guestEmail: data.guestEmail ? normalizeEmail(data.guestEmail) : null,
        reminderSentAt: null,
        updatedAt: new Date(),
      })
      .where(eq(meetings.id, id))
      .returning();

    const warning = data.sendInvite
      ? await sendInvite(updated, "REQUEST")
      : null;

    revalidateMeetings(dealId);
    return { success: true, ...(warning ? { warning } : {}) };
  } catch (error) {
    return actionError(error);
  }
}

/** Conclui (realizada, com resumo) ou cancela a reunião. */
export async function setMeetingOutcome(
  id: string,
  input: unknown,
): Promise<ActionResult & { warning?: string }> {
  try {
    const user = await requireUser();
    await assertMeetingAccess(user, id);
    const data = meetingOutcomeSchema.parse(input);

    const [meeting] = await db
      .update(meetings)
      .set({
        status: data.status,
        outcome: nullIfEmpty(data.outcome),
        updatedAt: new Date(),
      })
      .where(eq(meetings.id, id))
      .returning();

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

    const warning =
      data.status === "cancelada" ? await sendInvite(meeting, "CANCEL") : null;

    revalidateMeetings(meeting.dealId);
    return { success: true, ...(warning ? { warning } : {}) };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteMeeting(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await assertMeetingAccess(user, id);
    const [deleted] = await db
      .delete(meetings)
      .where(eq(meetings.id, id))
      .returning({ dealId: meetings.dealId });
    revalidateMeetings(deleted?.dealId ?? null);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

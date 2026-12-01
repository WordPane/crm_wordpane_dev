import "server-only";

import { getBranding } from "@/lib/brand/settings";
import type { Meeting } from "@/lib/db/schema";
import { sendEmail } from "@/lib/email/mailer";
import { getEmailSettings } from "@/lib/email/settings";
import { buildIcs } from "@/lib/meetings/calendar-links";
import { formatDateTime } from "@/lib/utils/format";

type InviteMeeting = Pick<Meeting, "id" | "title" | "startsAt" | "endsAt" | "location" | "notes">;

type InviteChanges = {
  request?: string[];
  cancel?: string[];
  cancelMeeting?: InviteMeeting;
  sequence: number;
};

/** Cada destinatário recebe uma mensagem e um ICS individuais para o mesmo evento. */
export async function sendMeetingInvites(meeting: InviteMeeting, changes: InviteChanges): Promise<string | null> {
  const deliveries = [
    ...(changes.cancel ?? []).map(email => ({ email, method: "CANCEL" as const, event: changes.cancelMeeting ?? meeting })),
    ...(changes.request ?? []).map(email => ({ email, method: "REQUEST" as const, event: meeting })),
  ];
  if (!deliveries.length) return null;
  try {
    const [settings, brand] = await Promise.all([getEmailSettings(), getBranding()]);
    if (!settings) return "Configure o SMTP em Configurações para enviar os convites por e-mail. Nenhuma mensagem foi enviada.";
    const failed: string[] = [];
    const batchSize = 4;
    for (let i = 0; i < deliveries.length; i += batchSize) {
      await Promise.all(deliveries.slice(i, i + batchSize).map(async ({ email, method, event }) => {
        const when = formatDateTime(event.startsAt);
        const cancelled = method === "CANCEL";
        const ics = buildIcs({ ...event, description: event.notes }, {
          method, organizer: { name: brand.appName, email: settings.fromEmail },
          attendeeEmail: email, sequence: changes.sequence,
        });
        const result = await sendEmail({
          to: email,
          subject: cancelled ? `Convite cancelado: ${event.title}` : `Convite: ${event.title} — ${when}`,
          title: cancelled ? "Convite cancelado" : "Você tem uma reunião agendada",
          intro: cancelled
            ? `Seu convite para a reunião "${event.title}", marcada para ${when}, foi cancelado.`
            : "Reservamos este horário para conversarmos. Aceite o convite anexo para adicionar a reunião à sua agenda.",
          rows: [
            { label: "Assunto", value: event.title },
            { label: "Quando", value: when },
            ...(event.location ? [{ label: "Onde", value: event.location }] : []),
          ],
          icalEvent: { method, content: ics },
        });
        if (!result.ok) failed.push(email);
      }));
    }
    return failed.length ? `Falha no envio do aviso de reunião para ${failed.join(", ")}.` : null;
  } catch {
    return "O envio dos avisos de reunião pelo SMTP não pôde ser confirmado.";
  }
}

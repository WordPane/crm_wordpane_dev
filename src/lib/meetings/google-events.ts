import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";

import { db, type DB } from "@/lib/db";
import { meetings, users, type Meeting } from "@/lib/db/schema";
import { CalendarError, organizerAccessToken } from "@/lib/meetings/google-account";

type GoogleEvent = {
  id?: string;
  status?: string;
  hangoutLink?: string;
  extendedProperties?: { private?: Record<string, string> };
  attendees?: { email: string; responseStatus?: string }[];
  conferenceData?: {
    createRequest?: { status?: { statusCode: string } };
    entryPoints?: { entryPointType: string; uri: string }[];
  };
};

const eventsUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
function eventId(id: string) { return id.replaceAll("-", ""); }

async function googleRequest(token: string, method: string, path: string, body?: object) {
  const response = await fetch(eventsUrl + path, {
    method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(9000), body: body ? JSON.stringify(body) : undefined,
  });
  if ([404, 410].includes(response.status) && (method === "GET" || method === "DELETE")) return null;
  if (response.status === 409 && method === "POST") return null;
  if (!response.ok) throw new CalendarError(response.status === 401 || response.status === 403
    ? "Verifique as permissões da conta Google do organizador e se o Google Meet está habilitado."
    : "O Google não confirmou a operação. Tente sincronizar novamente.");
  if (response.status === 204) return null;
  return await response.json() as GoogleEvent;
}

async function writeEvent(meeting: Meeting, token: string) {
  const id = eventId(meeting.id);
  const path = "/" + id;
  const updateQuery = "?conferenceDataVersion=1&sendUpdates=all";
  let event = await googleRequest(token, "GET", path);
  if (event?.status === "cancelled") throw new CalendarError("O evento foi removido no Google. Cancele esta reunião no CRM e agende uma nova.");
  if (event && event.extendedProperties?.private?.crmMeeting !== meeting.id) {
    throw new CalendarError("O evento localizado no Google pertence a outra reunião.");
  }
  const failed = event?.conferenceData?.createRequest?.status?.statusCode === "failure";
  if (!event || event.extendedProperties?.private?.revision !== String(meeting.googleRevision) || failed) {
    const email = meeting.googleInvite ? meeting.guestEmail : null;
    const previousGuest = event?.attendees?.find(a => a.email.toLowerCase() === email?.toLowerCase());
    const conference = !event || failed ? {
      createRequest: { requestId: failed ? randomUUID() : id, conferenceSolutionKey: { type: "hangoutsMeet" } },
    } : undefined;
    const body = {
      summary: meeting.title, start: { dateTime: meeting.startsAt.toISOString() }, end: { dateTime: meeting.endsAt.toISOString() },
      attendees: email ? [{ email, ...(previousGuest?.responseStatus ? { responseStatus: previousGuest.responseStatus } : {}) }] : [],
      extendedProperties: { private: { crmMeeting: meeting.id, revision: String(meeting.googleRevision) } },
      conferenceData: conference,
    };
    event = event
      ? await googleRequest(token, "PATCH", path + updateQuery, body)
      : await googleRequest(token, "POST", updateQuery, { ...body, id });
    if (!event) event = await googleRequest(token, "GET", path);
  }
  if (event?.conferenceData?.createRequest?.status?.statusCode === "pending") {
    // Normalmente o link fica pronto logo após o evento. A ação na ficha permite repetir.
    await new Promise(resolve => setTimeout(resolve, 400));
    event = await googleRequest(token, "GET", path);
  }
  if (!event || event.extendedProperties?.private?.crmMeeting !== meeting.id ||
      event.extendedProperties.private.revision !== String(meeting.googleRevision)) {
    throw new CalendarError("O Google ainda não confirmou a atualização do evento.");
  }
  const link = event.hangoutLink ?? event.conferenceData?.entryPoints?.find(e => e.entryPointType === "video")?.uri;
  if (!link || !/^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(link)) {
    throw new CalendarError(event.conferenceData?.createRequest?.status?.statusCode === "failure"
      ? "O Google não gerou o Meet. Confira se a conta permite videoconferências e sincronize novamente."
      : "O Google ainda está preparando o link. Abra a reunião e clique em Sincronizar Google Meet.");
  }
  return link;
}

export async function syncGoogleMeeting(id: string) {
  try {
    await db.transaction(async tx => {
      const [meeting] = await tx.select().from(meetings).where(eq(meetings.id, id)).for("update");
      if (!meeting?.googleAccountSub || !meeting.googleSyncPending || meeting.status === "cancelada") return;
      const token = await organizerAccessToken(meeting.googleOrganizerId, meeting.googleAccountSub, tx);
      const googleMeetUrl = await writeEvent(meeting, token);
      await tx.update(meetings).set({ googleMeetUrl, googleSyncPending: false }).where(eq(meetings.id, id));
    });
    return null;
  } catch (e) {
    return e instanceof CalendarError ? e.message : "A reunião foi salva. Abra a ficha para tentar sincronizar o Google Meet novamente.";
  }
}

/** Usado com a reunião bloqueada na transação local; exclusão repetida é idempotente. */
export async function removeGoogleEvent(meeting: Meeting, tx: Pick<DB, "select">, manualCancellation = false) {
  if (!meeting.googleAccountSub || meeting.status === "cancelada") return null;
  const [organizer] = meeting.googleOrganizerId ? await tx.select({ deletedAt: users.deletedAt })
    .from(users).where(eq(users.id, meeting.googleOrganizerId)).for("share") : [];
  if (!organizer || organizer.deletedAt) {
    if (!manualCancellation) throw new CalendarError("O organizador foi excluído. Um superadministrador precisa confirmar o cancelamento manual na ficha.");
    return "O CRM encerrou a reunião. Cancele o evento original no Google Agenda e avise os convidados.";
  }
  const token = await organizerAccessToken(meeting.googleOrganizerId, meeting.googleAccountSub, tx);
  const path = "/" + eventId(meeting.id);
  const event = await googleRequest(token, "GET", path);
  if (!event || event.status === "cancelled") return null;
  if (event.extendedProperties?.private?.crmMeeting !== meeting.id) {
    throw new CalendarError("O evento localizado no Google pertence a outra reunião.");
  }
  await googleRequest(token, "DELETE", path + "?sendUpdates=all");
  return null;
}

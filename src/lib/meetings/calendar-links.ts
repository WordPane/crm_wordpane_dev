/**
 * Convites de reunião sem integração OAuth: link "adicionar ao Google
 * Agenda" e arquivo .ics (Outlook, Apple, Google — qualquer cliente).
 * Funções puras: usadas no servidor (e-mail/rota) e no navegador.
 */

export type MeetingInvite = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  location?: string | null;
  description?: string | null;
};

/** 20261201T130000Z */
function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Escapa texto conforme RFC 5545 (vírgula, ponto e vírgula, barra, quebra). */
function icsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/** Dobra linhas longas em 75 octetos (RFC 5545 §3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ` ${rest.slice(74)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

export function googleCalendarUrl(m: MeetingInvite): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: m.title,
    dates: `${utcStamp(m.startsAt)}/${utcStamp(m.endsAt)}`,
  });
  if (m.description) params.set("details", m.description);
  if (m.location) params.set("location", m.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildIcs(
  m: MeetingInvite,
  options: {
    method?: "PUBLISH" | "REQUEST" | "CANCEL";
    organizer?: { name: string; email: string };
    attendeeEmail?: string | null;
    sequence?: number;
  } = {},
): string {
  const method = options.method ?? "PUBLISH";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CRM//Reunioes//PT-BR",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${m.id}@crm`,
    `DTSTAMP:${utcStamp(new Date())}`,
    `DTSTART:${utcStamp(m.startsAt)}`,
    `DTEND:${utcStamp(m.endsAt)}`,
    `SEQUENCE:${options.sequence ?? 0}`,
    `SUMMARY:${icsText(m.title)}`,
  ];
  if (m.description) lines.push(`DESCRIPTION:${icsText(m.description)}`);
  if (m.location) lines.push(`LOCATION:${icsText(m.location)}`);
  if (options.organizer) {
    lines.push(
      `ORGANIZER;CN=${icsText(options.organizer.name)}:mailto:${options.organizer.email}`,
    );
  }
  if (options.attendeeEmail) {
    lines.push(
      `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${options.attendeeEmail}`,
    );
  }
  if (method === "CANCEL") lines.push("STATUS:CANCELLED");
  lines.push(
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(m.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  );
  return lines.map(fold).join("\r\n") + "\r\n";
}

import { NextResponse } from "next/server";

import { getSessionUser, isTeam } from "@/lib/access/permissions";
import { buildIcs } from "@/lib/meetings/calendar-links";
import { getMeeting } from "@/lib/queries/meetings";

/** GET /api/meetings/:id/ics — convite da reunião para qualquer agenda. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user || !isTeam(user.role)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const { id } = await params;
  const meeting = await getMeeting(user, id);
  if (!meeting) {
    return NextResponse.json({ error: "Reunião não encontrada." }, { status: 404 });
  }

  const ics = buildIcs({
    id: meeting.id,
    title: meeting.title,
    startsAt: meeting.startsAt,
    endsAt: meeting.endsAt,
    location: meeting.location,
    description: meeting.notes,
  });
  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="reuniao-${meeting.id.slice(0, 8)}.ics"`,
    },
  });
}

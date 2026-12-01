import { NextResponse } from "next/server";

import { sendTaskReminders } from "@/lib/tasks/reminders";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const totals = await sendTaskReminders();
  const ok = totals.failures === 0;
  return NextResponse.json({ ok, ...totals }, { status: ok ? 200 : 500 });
}

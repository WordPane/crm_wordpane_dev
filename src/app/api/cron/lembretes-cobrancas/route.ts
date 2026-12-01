import { addDays, format, parseISO } from "date-fns";
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { SQL_TODAY } from "@/lib/db/business-date";
import { charges, type Charge } from "@/lib/db/schema";
import { notifyWeeklyBillingPreview } from "@/lib/finance/weekly-billing-preview";
import { getChargeReminderSettings } from "@/lib/finance/reminder-settings";
import { notifyChargeReminder, type ChargeReminderKind } from "@/lib/notifications";
import { businessToday } from "@/lib/utils/format";

/** Ainda não recebeu lembrete hoje (fuso de Brasília). */
const notRemindedToday = or(
  isNull(charges.lastReminderAt),
  sql`(${charges.lastReminderAt} AT TIME ZONE 'America/Sao_Paulo')::date < ${SQL_TODAY}`,
)!;

/**
 * GET /api/cron/lembretes-cobrancas — lembretes diários de cobrança, conforme
 * Configurações → Financeiro: N dias antes do vencimento, no dia e, depois de
 * vencida, a cada N dias até um limite. Rodar 1x ao dia (ex.: 9h).
 * Protegido pelo header Authorization: Bearer $CRON_SECRET.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const settings = await getChargeReminderSettings();
  if (!settings.enabled) {
    return NextResponse.json({ ok: true, sent: 0, disabled: true, weeklyBillingPreviews: await notifyWeeklyBillingPreview() });
  }

  const today = businessToday();
  const open = inArray(charges.status, ["pending", "overdue"]);
  const queue: { charge: Charge; kind: ChargeReminderKind }[] = [];

  if (settings.beforeDays > 0) {
    const target = format(addDays(parseISO(today), settings.beforeDays), "yyyy-MM-dd");
    const rows = await db
      .select()
      .from(charges)
      .where(and(open, eq(charges.dueDate, target), notRemindedToday))
      .limit(200);
    queue.push(...rows.map((charge) => ({ charge, kind: "upcoming" as const })));
  }

  if (settings.onDueDate) {
    const rows = await db
      .select()
      .from(charges)
      .where(and(open, eq(charges.dueDate, today), notRemindedToday))
      .limit(200);
    queue.push(...rows.map((charge) => ({ charge, kind: "due_today" as const })));
  }

  if (settings.afterMax > 0) {
    const every = Math.max(1, settings.afterEveryDays);
    const rows = await db
      .select()
      .from(charges)
      .where(
        and(
          open,
          lt(charges.dueDate, today),
          lt(charges.overdueReminderCount, settings.afterMax),
          notRemindedToday,
          // 1º lembrete pós-vencimento logo no dia seguinte; depois a cada N dias
          or(
            eq(charges.overdueReminderCount, 0),
            sql`(${charges.lastReminderAt} AT TIME ZONE 'America/Sao_Paulo')::date <= ${SQL_TODAY} - ${every}::int`,
          ),
        ),
      )
      .limit(200);
    queue.push(...rows.map((charge) => ({ charge, kind: "overdue" as const })));
  }

  let sent = 0;
  for (const { charge, kind } of queue) {
    try {
      if (await notifyChargeReminder(charge, kind)) sent += 1;
    } catch (error) {
      console.error(`Falha no lembrete da cobrança ${charge.id}:`, error);
    }
  }

  return NextResponse.json({ ok: true, sent, checked: queue.length, weeklyBillingPreviews: await notifyWeeklyBillingPreview(today) });
}

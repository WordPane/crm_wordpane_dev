import { and, eq, isNull, lte, or } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { taskRecurrenceRules } from "@/lib/db/schema";
import { generateRecurrenceOccurrences } from "@/server/actions/tasks";
import { businessToday } from "@/lib/utils/format";

/**
 * GET /api/cron/tarefas-recorrentes — gera ocorrências de tarefas recorrentes.
 * 1x ao dia. Protegido pelo header Authorization: Bearer $CRON_SECRET.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const today = businessToday();

  const rules = await db
    .select()
    .from(taskRecurrenceRules)
    .where(
      and(
        eq(taskRecurrenceRules.active, true),
        or(
          isNull(taskRecurrenceRules.lastGeneratedDate),
          lte(taskRecurrenceRules.lastGeneratedDate, today),
        ),
      ),
    );

  let generated = 0;
  for (const rule of rules) {
    try {
      const ids = await generateRecurrenceOccurrences(rule, today);
      generated += ids.length;
    } catch (error) {
      console.error(`Falha ao gerar recorrência ${rule.id}:`, error);
    }
  }

  return NextResponse.json({ ok: true, generated, checked: rules.length });
}

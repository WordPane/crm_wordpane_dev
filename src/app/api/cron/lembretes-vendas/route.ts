import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { SQL_TODAY } from "@/lib/db/business-date";
import { deals, dealStages, meetings } from "@/lib/db/schema";
import { emailNotificationRecipients, queueNotifications, type NotificationInput } from "@/lib/notifications";
import { auditDueQuoteFollowups } from "@/lib/queries/quote-followups";
import { formatDateTime } from "@/lib/utils/format";

const TZ = "America/Sao_Paulo";

/**
 * GET /api/cron/lembretes-vendas — resumo diário do vendedor:
 * retornos de hoje/atrasados e reuniões do dia (1 notificação por item,
 * no máximo uma vez por dia). Protegido por Authorization: Bearer $CRON_SECRET.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const localDay = (column: typeof deals.nextContactAt | typeof meetings.startsAt) =>
    sql`(${column} AT TIME ZONE ${TZ})::date`;
  const notRemindedToday = (column: typeof deals.followUpRemindedAt) =>
    or(isNull(column), sql`(${column} AT TIME ZONE ${TZ})::date < ${SQL_TODAY}`)!;

  const [followUps, todayMeetings] = await Promise.all([
    db
      .select({
        id: deals.id,
        title: deals.title,
        contactName: deals.contactName,
        contactPhone: deals.contactPhone,
        ownerId: deals.ownerId,
        nextContactAt: deals.nextContactAt,
        overdue: sql<boolean>`${localDay(deals.nextContactAt)} < ${SQL_TODAY}`,
      })
      .from(deals)
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(
        and(
          isNotNull(deals.ownerId),
          isNotNull(deals.nextContactAt),
          or(isNull(deals.stageId), eq(dealStages.isFinal, false)),
          sql`${localDay(deals.nextContactAt)} <= ${SQL_TODAY}`,
          notRemindedToday(deals.followUpRemindedAt),
        ),
      )
      .limit(200),
    db
      .select({
        id: meetings.id,
        title: meetings.title,
        startsAt: meetings.startsAt,
        location: meetings.location,
        ownerId: meetings.ownerId,
        dealId: meetings.dealId,
        companyId: meetings.companyId,
      })
      .from(meetings)
      .where(
        and(
          eq(meetings.status, "agendada"),
          isNotNull(meetings.ownerId),
          isNull(meetings.reminderSentAt),
          sql`${localDay(meetings.startsAt)} = ${SQL_TODAY}`,
        ),
      )
      .limit(200),
  ]);

  const now = new Date();
  let sent = 0;

  for (const d of followUps) {
    try {
      const when = formatDateTime(d.nextContactAt!);
      const notice: NotificationInput = {
        type: d.overdue ? "deal.follow_up_overdue" : "deal.follow_up",
        title: d.overdue
          ? `Retorno atrasado: ${d.contactName}`
          : `Retornar hoje: ${d.contactName}`,
        body: d.overdue
          ? `O retorno de "${d.title}" estava marcado para ${when}.`
          : `Você marcou de falar com ${d.contactName} sobre "${d.title}" (${when}).`,
        href: `/admin/vendas/${d.id}`,
        rows: [
          { label: "Oportunidade", value: d.title },
          { label: "Contato", value: d.contactName },
          ...(d.contactPhone ? [{ label: "Telefone", value: d.contactPhone }] : []),
          { label: "Quando", value: when },
        ],
        cta: { label: "Abrir oportunidade", url: `/admin/vendas/${d.id}` },
      };
      const emails = await db.transaction(async (tx) => {
        const [claimed] = await tx.update(deals).set({ followUpRemindedAt: now })
          .where(and(
            eq(deals.id, d.id),
            eq(deals.ownerId, d.ownerId!),
            isNull(deals.closedAt),
            sql`${localDay(deals.nextContactAt)} <= ${SQL_TODAY}`,
            notRemindedToday(deals.followUpRemindedAt),
          )).returning({ id: deals.id });
        return claimed ? queueNotifications(tx, [d.ownerId!], notice) : null;
      });
      if (!emails) continue;
      await emailNotificationRecipients(emails, notice);
      sent += 1;
    } catch (error) {
      console.error(`Falha no lembrete de retorno ${d.id}:`, error);
    }
  }

  for (const m of todayMeetings) {
    try {
      const href = m.dealId ? `/admin/vendas/${m.dealId}` : "/admin/agenda";
      const when = formatDateTime(m.startsAt);
      const notice: NotificationInput = {
        type: "meeting.today",
        companyId: m.companyId,
        title: `Reunião hoje: ${m.title}`,
        body: `Você tem a reunião "${m.title}" às ${when.split(" ").pop()}.`,
        href,
        rows: [
          { label: "Assunto", value: m.title },
          { label: "Quando", value: when },
          ...(m.location ? [{ label: "Onde", value: m.location }] : []),
        ],
        cta: { label: "Ver detalhes", url: href },
      };
      const emails = await db.transaction(async (tx) => {
        const [claimed] = await tx.update(meetings).set({ reminderSentAt: now })
          .where(and(
            eq(meetings.id, m.id),
            eq(meetings.ownerId, m.ownerId!),
            eq(meetings.status, "agendada"),
            sql`${localDay(meetings.startsAt)} = ${SQL_TODAY}`,
            isNull(meetings.reminderSentAt),
          )).returning({ id: meetings.id });
        return claimed ? queueNotifications(tx, [m.ownerId!], notice) : null;
      });
      if (!emails) continue;
      await emailNotificationRecipients(emails, notice);
      sent += 1;
    } catch (error) {
      console.error(`Falha no lembrete da reunião ${m.id}:`, error);
    }
  }

  return NextResponse.json({
    ok: true,
    sent,
    followUps: followUps.length,
    meetings: todayMeetings.length,
    quoteFollowupsDue: await auditDueQuoteFollowups(),
  });
}

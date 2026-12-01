import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import { companyInPortfolio } from "@/lib/access/company-portfolio";
import { db, type DB } from "@/lib/db";
import {
  appSettings,
  demands,
  users,
} from "@/lib/db/schema";
import { demandSla, slaHours } from "@/lib/demand-sla";
import { logActivity } from "@/lib/activities";
import {
  emailNotificationRecipients,
  queueNotifications,
  type NotificationInput,
} from "@/lib/notifications";

export const SUPPORT_CLOSE_KEY = "support.autoCloseDays";
const DAY = 24 * 60 * 60 * 1000;

export async function getAutoCloseDays(
  connection: Pick<DB, "select"> = db,
): Promise<number> {
  const [setting] = await connection
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, SUPPORT_CLOSE_KEY))
    .for("share");
  const value = setting?.value;
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 90
    ? value
    : 0;
}

export async function processDemandDeadlines() {
  const eligibleAssignee = sql`EXISTS (SELECT 1 FROM ${users} u WHERE u.id = ${demands.assigneeId}
    AND u.status = 'active' AND (u.role = 'super_admin' OR (u.role = 'admin'
    AND (u.allowed_modules IS NULL OR 'demandas' = ANY(u.allowed_modules))
    AND ${companyInPortfolio(sql`u.id`, sql`u.company_access_mode`, demands.companyId)})))`;
  const hasClients = sql`EXISTS (SELECT 1 FROM ${users} u WHERE u.company_id = ${demands.companyId} AND u.role = 'client' AND u.status = 'active')`;
  function overdue(kind: "response" | "resolution") {
    const clauses = Object.entries(slaHours).map(
      ([priority, hours]) => sql`WHEN ${priority} THEN ${hours[kind]}::int`,
    );
    const start =
      kind === "response" ? demands.createdAt : demands.resolutionStartedAt;
    return sql`${start} + ((CASE ${demands.priority} ${sql.join(clauses, sql` `)} END) * interval '1 hour') <= now()`;
  }
  const { emails, processed } = await db.transaction(async (tx) => {
    const days = await getAutoCloseDays(tx);
    const now = new Date();
    const due = or(
      and(
        inArray(demands.status, ["aberta", "em_analise", "em_andamento"]),
        isNotNull(demands.assigneeId),
        eligibleAssignee,
        or(
          and(
            eq(demands.responseAlerted, false),
            isNull(demands.firstResponseAt),
            overdue("response"),
          ),
          and(eq(demands.resolutionAlerted, false), overdue("resolution")),
        ),
      ),
      days > 0
        ? and(
            eq(demands.status, "concluida"),
            isNotNull(demands.resolvedAt),
            hasClients,
            or(
              and(
                isNull(demands.closeWarningAt),
                sql`${demands.resolvedAt} <= now() - (${days - 1}::int * interval '1 day')`,
              ),
              and(
                isNotNull(demands.closeWarningAt),
                sql`${demands.resolvedAt} <= now() - (${days}::int * interval '1 day')`,
                sql`${demands.closeWarningAt} <= now() - interval '1 day'`,
              ),
            ),
          )
        : undefined,
    );
    const rows = await tx
      .select()
      .from(demands)
      .where(due)
      .orderBy(demands.createdAt)
      .limit(100)
      .for("update", { skipLocked: true });
    const emails: { ids: string[]; notice: NotificationInput }[] = [];
    for (const demand of rows) {
      if (demand.status === "concluida") {
        const clients = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.companyId, demand.companyId),
              eq(users.role, "client"),
              eq(users.status, "active"),
            ),
          );
        if (!clients.length) continue;
        const closing = demand.closeWarningAt !== null;
        const closeAt = new Date(
          Math.max(
            now.getTime() + DAY,
            demand.resolvedAt!.getTime() + days * DAY,
          ),
        );
        const notice: NotificationInput = {
          type: closing ? "demand.closed" : "demand.closing",
          title: closing ? "Demanda encerrada" : "Sua demanda será encerrada",
          body: closing
            ? `A demanda "${demand.title}" foi encerrada.`
            : `A demanda "${demand.title}" será encerrada a partir de ${closeAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Responda pelo portal se precisar de continuidade.`,
          href: `/portal/demandas/${demand.id}`,
        };
        const ids = await queueNotifications(
          tx,
          clients.map((c) => c.id),
          notice,
        );
        emails.push({ ids, notice });
        await tx
          .update(demands)
          .set(
            closing
              ? { status: "encerrada", updatedAt: now }
              : { closeWarningAt: now },
          )
          .where(eq(demands.id, demand.id));
        if (closing)
          await logActivity(
            {
              actorId: null,
              companyId: demand.companyId,
              entityType: "demand",
              entityId: demand.id,
              action: "demand.status_changed",
              metadata: {
                title: demand.title,
                from: "Concluída",
                to: "Encerrada",
              },
            },
            tx,
          );
      } else if (demand.assigneeId) {
        const sla = demandSla(demand, new Date());
        const first = sla.responseOverdue && !demand.responseAlerted;
        const resolution = sla.resolutionOverdue && !demand.resolutionAlerted;
        if (!first && !resolution) continue;
        const notice: NotificationInput = {
          type: "demand.sla",
          title: "Prazo de atendimento excedido",
          body: `${demand.title} — ${[first && "primeira resposta", resolution && "solução"].filter(Boolean).join(" e ")} em atraso.`,
          href: `/admin/demandas/${demand.id}`,
        };
        const ids = await queueNotifications(tx, [demand.assigneeId], notice);
        emails.push({ ids, notice });
        await tx
          .update(demands)
          .set({
            responseAlerted: demand.responseAlerted || first,
            resolutionAlerted: demand.resolutionAlerted || resolution,
          })
          .where(eq(demands.id, demand.id));
      }
    }
    return { emails, processed: rows.length };
  });
  for (const { ids, notice } of emails)
    await emailNotificationRecipients(ids, notice);
  return { processed };
}

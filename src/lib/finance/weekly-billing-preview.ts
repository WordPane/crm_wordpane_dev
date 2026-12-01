import { and, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import { companyInPortfolio } from "@/lib/access/company-portfolio";
import { db } from "@/lib/db";
import { projects, timeEntries, users, weeklyBillingPreviewReceipts } from "@/lib/db/schema";
import { emailNotificationRecipients, queueNotifications } from "@/lib/notifications";
import { unbilledTime } from "@/lib/queries/billable-hours";
import { businessToday } from "@/lib/utils/format";

export async function notifyWeeklyBillingPreview(today = businessToday()) {
  if (new Date(today + "T12:00:00Z").getUTCDay() !== 5) return 0;
  const recipients = await db.select({ id: users.id }).from(users).where(and(
    eq(users.status, "active"), isNull(users.deletedAt), inArray(users.role, ["admin", "super_admin"]),
    or(eq(users.role, "super_admin"), isNull(users.allowedModules), sql`'financeiro' = ANY(${users.allowedModules})`),
    exists(db.select({ id: timeEntries.id }).from(timeEntries).innerJoin(projects, eq(projects.id, timeEntries.projectId))
      .where(and(unbilledTime, or(eq(users.role, "super_admin"), companyInPortfolio(users.id, users.companyAccessMode, projects.companyId))))),
  ));
  if (!recipients.length) return 0;
  const notice = {
    type: "charge.time_preview", href: "/admin/financeiro/horas", title: "Prévia semanal de horas a faturar",
    body: "Confira os lançamentos pendentes e as tarifas dos projetos da sua carteira.",
  };
  const result = await db.transaction(async tx => {
    const claimed = await tx.insert(weeklyBillingPreviewReceipts)
      .values(recipients.map(r => ({ userId: r.id, reviewDate: today })))
      .onConflictDoNothing().returning({ id: weeklyBillingPreviewReceipts.userId });
    const emailIds = await queueNotifications(tx, claimed.map(r => r.id), notice);
    return { count: claimed.length, emailIds };
  });
  await emailNotificationRecipients(result.emailIds, notice);
  return result.count;
}

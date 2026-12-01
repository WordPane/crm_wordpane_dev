import { and, asc, eq, isNull, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { milestoneRequests as requests, milestones, projects } from "@/lib/db/schema";
import { emailNotificationRecipients, queueNotifications, type NotificationInput } from "@/lib/notifications";
import { requestReviewer } from "@/lib/queries/milestone-requests";
import { businessToday } from "@/lib/utils/format";

export async function remindOverdueMilestoneRequests() {
  const notices = await db.transaction(async tx => {
    const rows = await tx.select({ id: requests.id, companyId: projects.companyId, projectId: projects.id, reviewer: requestReviewer })
      .from(requests).innerJoin(milestones, eq(milestones.id, requests.milestoneId)).innerJoin(projects, eq(projects.id, milestones.projectId))
      .where(and(eq(requests.companyId, projects.companyId), eq(milestones.status, "aguardando_cliente"),
        isNull(requests.closedAt), isNull(requests.respondedAt), isNull(requests.remindedAt), lt(requests.dueDate, businessToday())))
      .orderBy(asc(requests.dueDate), asc(requests.id)).limit(100).for("update", { of: requests, skipLocked: true });
    const notices = [];
    for (const row of rows) {
      if (!row.reviewer) continue;
      const notice: NotificationInput = { type: "project.client_request_overdue", companyId: row.companyId,
        title: "Prazo de resposta do cliente vencido", href: `/admin/projetos/${row.projectId}?tab=etapas#pedido-${row.id}` };
      const emails = await queueNotifications(tx, [row.reviewer], notice);
      await tx.update(requests).set({ remindedAt: new Date() }).where(eq(requests.id, row.id));
      notices.push({ emails, notice });
    }
    return notices;
  });
  for (const { emails, notice } of notices) await emailNotificationRecipients(emails, notice);
  return notices.length;
}

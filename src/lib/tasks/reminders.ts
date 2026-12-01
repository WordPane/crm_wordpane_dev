import "server-only";

import { and, asc, eq, exists, gt, lt, lte, notExists, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { projects, taskReminderReceipts, tasks, taskStatuses, users } from "@/lib/db/schema";
import { emailNotificationRecipients, queueNotifications, type NotificationInput } from "@/lib/notifications";
import { openTaskCondition } from "@/lib/queries/operational-filters";
import { eligibleTaskAssignee, taskAssignedTo } from "@/lib/tasks/assignees";
import { businessToday, formatDate } from "@/lib/utils/format";

function pendingRecipient(today: string) {
  return and(
    taskAssignedTo(users.id),
    eligibleTaskAssignee(projects.id, projects.companyId),
    notExists(db.select({ id: taskReminderReceipts.userId }).from(taskReminderReceipts).where(and(
      eq(taskReminderReceipts.taskId, tasks.id),
      eq(taskReminderReceipts.userId, users.id),
      sql`${taskReminderReceipts.latestDate} >= ${today}::date`,
    ))),
  );
}

function dueForReminder(today: string) {
  return and(openTaskCondition, lte(tasks.dueDate, sql`${today}::date + 1`));
}

async function remindTask(taskId: string, today: string) {
  const job = await db.transaction(async tx => {
    const [task] = await tx.select({
      id: tasks.id, title: tasks.title, due: tasks.dueDate, projectName: projects.name, companyId: projects.companyId,
    }).from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .leftJoin(taskStatuses, eq(taskStatuses.id, tasks.statusId))
      .where(and(eq(tasks.id, taskId), dueForReminder(today))).for("update", { of: tasks });
    if (!task?.due) return null;

    const recipients = await tx.select({ id: users.id }).from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .innerJoin(users, pendingRecipient(today))
      .where(eq(tasks.id, taskId));
    if (!recipients.length) return null;

    const claimed = await tx.insert(taskReminderReceipts)
      .values(recipients.map(user => ({ taskId, userId: user.id, latestDate: today })))
      .onConflictDoUpdate({
        target: [taskReminderReceipts.taskId, taskReminderReceipts.userId],
        set: { latestDate: today },
        setWhere: lt(taskReminderReceipts.latestDate, today),
      }).returning({ id: taskReminderReceipts.userId });
    if (!claimed.length) return null;

    const overdue = task.due < today;
    const due = formatDate(task.due);
    const timing = overdue ? "venceu" : task.due === today ? "vence hoje" : "vence amanhã";
    const notice: NotificationInput = {
      assignedTaskId: taskId,
      companyId: task.companyId,
      type: overdue ? "task.overdue" : "task.due_soon",
      title: overdue ? `Tarefa vencida: "${task.title}"` : `Prazo próximo: "${task.title}"`,
      body: `A tarefa "${task.title}" ${timing} (${due}) no projeto ${task.projectName}.`,
      href: `/admin/tarefas/${taskId}`,
      rows: [
        { label: "Projeto", value: task.projectName },
        { label: "Tarefa", value: task.title },
        { label: "Prazo", value: due },
      ],
    };
    const emailIds = await queueNotifications(tx, claimed.map(user => user.id), notice);
    await tx.update(tasks).set({ lastReminderAt: new Date() }).where(eq(tasks.id, taskId));
    return { emailIds, notice, overdue, count: claimed.length };
  });
  if (job) await emailNotificationRecipients(job.emailIds, job.notice);
  return job;
}

/** Um recibo por responsável limita o aviso a uma vez por dia no fuso do CRM. */
export async function sendTaskReminders(today = businessToday()) {
  const totals = { sent: 0, dueSoon: 0, overdue: 0, failures: 0 };
  let cursor: string | undefined;
  const batchSize = 100;
  for (;;) {
    const batch = await db.select({ id: tasks.id }).from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .leftJoin(taskStatuses, eq(taskStatuses.id, tasks.statusId))
      .where(and(
        cursor ? gt(tasks.id, cursor) : undefined,
        dueForReminder(today),
        exists(db.select({ id: users.id }).from(users).where(pendingRecipient(today))),
      )).orderBy(asc(tasks.id)).limit(batchSize);
    for (const task of batch) {
      try {
        const job = await remindTask(task.id, today);
        if (job) {
          totals.sent += job.count;
          if (job.overdue) totals.overdue += job.count;
          else totals.dueSoon += job.count;
        }
      } catch (error) {
        totals.failures++;
        console.error(`Falha no lembrete da tarefa ${task.id}:`, error);
      }
    }
    if (batch.length < batchSize) return totals;
    cursor = batch[batch.length - 1].id;
  }
}

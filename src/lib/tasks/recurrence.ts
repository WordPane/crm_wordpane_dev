import "server-only";

import { addDays, addMonths, format, getDaysInMonth, parseISO, setDate } from "date-fns";
import { and, asc, eq, exists, or } from "drizzle-orm";

import { db } from "@/lib/db";
import { projects, taskAssignees, taskRecurrenceAssignees, taskRecurrenceRules, tasks, taskStatuses, users } from "@/lib/db/schema";
import { deliverTaskAssignment, queueTaskAssignment } from "@/lib/notifications";
import { eligibleTaskAssignee } from "@/lib/tasks/assignees";

function nextDate(previous: string, frequency: string, startDate: string): string {
  const date = parseISO(previous);
  if (frequency === "mensal") {
    const month = addMonths(date, 1);
    const day = Math.min(parseISO(startDate).getDate(), getDaysInMonth(month));
    return format(setDate(month, day), "yyyy-MM-dd");
  }
  return format(addDays(date, frequency === "quinzenal" ? 14 : 7), "yyyy-MM-dd");
}

/** O cron e a criação manual compartilham o mesmo cursor, bloqueado até o commit. */
export async function generateRecurrenceOccurrences(ruleId: string, today: string): Promise<string[]> {
  const result = await db.transaction(async (tx) => {
    const [record] = await tx.select({
      rule: taskRecurrenceRules, projectName: projects.name, companyId: projects.companyId,
    }).from(taskRecurrenceRules)
      .innerJoin(projects, eq(projects.id, taskRecurrenceRules.projectId))
      .where(eq(taskRecurrenceRules.id, ruleId)).for("update", { of: taskRecurrenceRules });
    if (!record?.rule.active) return null;
    const { rule, projectName, companyId } = record;

    let date = rule.lastGeneratedDate && rule.lastGeneratedDate >= rule.startDate
      ? nextDate(rule.lastGeneratedDate, rule.frequency, rule.startDate)
      : rule.startDate;
    const end = rule.endDate && rule.endDate < today ? rule.endDate : today;
    if (date > end) return null;
    const [status] = await tx.select({ id: taskStatuses.id, isFinal: taskStatuses.isFinal })
      .from(taskStatuses)
      .where(rule.statusId ? eq(taskStatuses.id, rule.statusId) : eq(taskStatuses.active, true))
      .orderBy(asc(taskStatuses.position)).limit(1);

    const selected = await tx.select({ id: users.id }).from(users).where(and(
      eligibleTaskAssignee(rule.projectId, companyId),
      or(
        rule.ownerId ? eq(users.id, rule.ownerId) : undefined,
        exists(tx.select({ id: taskRecurrenceAssignees.userId }).from(taskRecurrenceAssignees).where(and(
          eq(taskRecurrenceAssignees.ruleId, ruleId), eq(taskRecurrenceAssignees.userId, users.id),
        ))),
      ),
    )).orderBy(asc(users.id));
    const assignees = selected.map(user => user.id);
    const ownerId = rule.ownerId && assignees.includes(rule.ownerId) ? rule.ownerId : assignees[0] ?? null;
    const extraIds = assignees.filter(id => id !== ownerId);
    const ids: string[] = [];
    let lastDate = date;
    while (date <= end) {
      const [task] = await tx.insert(tasks).values({
        projectId: rule.projectId, milestoneId: rule.milestoneId,
        title: rule.title, description: rule.description, ownerId,
        priority: rule.priority, dueDate: date, statusId: status?.id,
        completedAt: status?.isFinal ? new Date() : null,
        visibleToClient: rule.visibleToClient, createdBy: rule.createdBy,
      }).returning({ id: tasks.id });
      if (extraIds.length) {
        await tx.insert(taskAssignees).values(extraIds.map(userId => ({ taskId: task.id, userId })));
      }
      ids.push(task.id);
      lastDate = date;
      date = nextDate(date, rule.frequency, rule.startDate);
    }
    await tx.update(taskRecurrenceRules).set({ lastGeneratedDate: lastDate, updatedAt: new Date() })
      .where(eq(taskRecurrenceRules.id, ruleId));
    // Na recuperação de datas anteriores, um aviso aponta para a ocorrência mais recente.
    const notice = await queueTaskAssignment(tx, {
      actorId: null, actorName: "Sistema", addedOwnerIds: assignees, occurrenceCount: ids.length,
      taskId: ids[ids.length - 1], taskTitle: rule.title, projectId: rule.projectId, projectName,
    });
    return { ids, notice };
  });

  if (!result) return [];
  await deliverTaskAssignment(result.notice);
  return result.ids;
}

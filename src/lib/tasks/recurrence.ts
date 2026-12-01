import "server-only";

import { addDays, addMonths, format, getDaysInMonth, parseISO, setDate } from "date-fns";
import { asc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { projects, taskRecurrenceRules, tasks, taskStatuses } from "@/lib/db/schema";
import { notifyTaskAssigned } from "@/lib/notifications";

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
    const [rule] = await tx.select().from(taskRecurrenceRules)
      .where(eq(taskRecurrenceRules.id, ruleId)).for("update");
    if (!rule?.active) return null;

    let date = rule.lastGeneratedDate && rule.lastGeneratedDate >= rule.startDate
      ? nextDate(rule.lastGeneratedDate, rule.frequency, rule.startDate)
      : rule.startDate;
    const end = rule.endDate && rule.endDate < today ? rule.endDate : today;
    if (date > end) return null;
    const [status] = await tx.select({ id: taskStatuses.id, isFinal: taskStatuses.isFinal })
      .from(taskStatuses)
      .where(rule.statusId ? eq(taskStatuses.id, rule.statusId) : eq(taskStatuses.active, true))
      .orderBy(asc(taskStatuses.position)).limit(1);

    const ids: string[] = [];
    let lastDate = date;
    while (date <= end) {
      const [task] = await tx.insert(tasks).values({
        projectId: rule.projectId, milestoneId: rule.milestoneId,
        title: rule.title, description: rule.description, ownerId: rule.ownerId,
        priority: rule.priority, dueDate: date, statusId: status?.id,
        completedAt: status?.isFinal ? new Date() : null,
        visibleToClient: rule.visibleToClient, createdBy: rule.createdBy,
      }).returning({ id: tasks.id });
      ids.push(task.id);
      lastDate = date;
      date = nextDate(date, rule.frequency, rule.startDate);
    }
    await tx.update(taskRecurrenceRules).set({ lastGeneratedDate: lastDate, updatedAt: new Date() })
      .where(eq(taskRecurrenceRules.id, ruleId));
    return { ids, rule };
  });

  if (!result) return [];
  const { ids, rule } = result;
  if (rule.ownerId && rule.ownerId !== rule.createdBy) {
    const [project] = await db.select({ name: projects.name }).from(projects)
      .where(eq(projects.id, rule.projectId));
    if (project) await notifyTaskAssigned({
      actorId: rule.createdBy ?? rule.ownerId, actorName: "Sistema", ownerId: rule.ownerId,
      taskId: ids[ids.length - 1], taskTitle: rule.title, projectId: rule.projectId, projectName: project.name,
    });
  }
  return ids;
}

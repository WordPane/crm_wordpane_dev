"use server";

import { requireTeamModule } from "@/lib/access/module-guard";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  assertProjectAccess,
  requireUser,
  type SessionUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { openTaskCondition } from "@/lib/queries/operational-filters";
import { db } from "@/lib/db";
import {
  activities,
  attachments,
  demands,
  milestones,
  projects,
  taskChecklistItems,
  taskDependencies,
  taskRecurrenceRules,
  tasks,
  taskStatuses,
  users,
} from "@/lib/db/schema";
import { notifyTaskAssigned } from "@/lib/notifications";
import { getStorage } from "@/lib/storage";
import { generateRecurrenceOccurrences } from "@/lib/tasks/recurrence";
import { businessToday } from "@/lib/utils/format";
import {
  checklistItemSchema,
  checklistItemUpdateSchema,
  taskFormSchema,
  taskRecurrenceSchema,
  taskUpdateSchema,
} from "@/lib/validations/task";
import {
  actionError,
  nullIfEmpty,
  type ActionResult,
} from "@/server/actions/utils";

/** Tarefa + projeto, com acesso garantido (empresa atribuída ou membro do projeto). */
async function getScopedTask(user: SessionUser, taskId: string) {
  const [row] = await db
    .select({ task: tasks, project: projects })
    .from(tasks)
    .innerJoin(projects, eq(tasks.projectId, projects.id))
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!row) return null;
  await assertProjectAccess(user, row.project);
  return row;
}

function revalidateTask(taskId: string, projectId: string) {
  revalidatePath("/admin/tarefas");
  revalidatePath(`/admin/tarefas/${taskId}`);
  revalidatePath(`/admin/projetos/${projectId}`);
  revalidatePath("/admin/projetos");
}

async function milestoneBelongsToProject(projectId: string, milestoneId?: string) {
  if (!milestoneId) return true;
  const [row] = await db.select({ id: milestones.id }).from(milestones)
    .where(and(eq(milestones.id, milestoneId), eq(milestones.projectId, projectId)));
  return Boolean(row);
}

export async function createTask(
  projectId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const data = taskFormSchema.parse(input);

    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) return { error: "Projeto não encontrado." };
    await assertProjectAccess(user, project);

    if (!(await milestoneBelongsToProject(projectId, data.milestoneId))) {
      return { error: "Etapa não encontrada neste projeto." };
    }
    const [status] = await db.select({ id: taskStatuses.id, isFinal: taskStatuses.isFinal })
      .from(taskStatuses)
      .where(data.statusId ? eq(taskStatuses.id, data.statusId) : eq(taskStatuses.active, true))
      .orderBy(asc(taskStatuses.position)).limit(1);
    if (data.statusId && !status) return { error: "Status não encontrado." };

    const [created] = await db
      .insert(tasks)
      .values({
        projectId,
        milestoneId: data.milestoneId || null,
        title: data.title,
        description: nullIfEmpty(data.description),
        ownerId: data.ownerId || null,
        priority: data.priority,
        dueDate: data.dueDate || null,
        statusId: status?.id,
        completedAt: status?.isFinal ? new Date() : null,
        visibleToClient: data.visibleToClient,
        createdBy: user.id,
      })
      .returning({ id: tasks.id });

    await logActivity({
      actorId: user.id,
      companyId: project.companyId,
      projectId,
      entityType: "task",
      entityId: created.id,
      action: "task.created",
      metadata: { title: data.title },
    });

    await notifyTaskAssigned({
      actorId: user.id,
      actorName: user.name,
      ownerId: data.ownerId || null,
      taskId: created.id,
      taskTitle: data.title,
      projectId,
      projectName: project.name,
    });

    revalidateTask(created.id, projectId);
    return { success: true, id: created.id };
  } catch (error) {
    return actionError(error);
  }
}

/** Edição parcial da tarefa (título/descrição no dialog; responsável/visibilidade na sidebar). */
export async function updateTask(
  taskId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const scoped = await getScopedTask(user, taskId);
    if (!scoped) return { error: "Tarefa não encontrada." };
    const data = taskUpdateSchema.parse(input);

    // Troca de etapa: valida que a etapa pertence ao projeto e prepara o log
    let milestoneChange: { from: string | null; to: string | null } | null =
      null;
    if (
      data.milestoneId !== undefined &&
      (data.milestoneId || null) !== scoped.task.milestoneId
    ) {
      let newName: string | null = null;
      if (data.milestoneId) {
        const [ms] = await db
          .select({ name: milestones.name, projectId: milestones.projectId })
          .from(milestones)
          .where(eq(milestones.id, data.milestoneId))
          .limit(1);
        if (!ms || ms.projectId !== scoped.project.id) {
          return { error: "Etapa não encontrada neste projeto." };
        }
        newName = ms.name;
      }
      let oldName: string | null = null;
      if (scoped.task.milestoneId) {
        const [old] = await db
          .select({ name: milestones.name })
          .from(milestones)
          .where(eq(milestones.id, scoped.task.milestoneId))
          .limit(1);
        oldName = old?.name ?? null;
      }
      milestoneChange = { from: oldName, to: newName };
    }

    await db
      .update(tasks)
      .set({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined
          ? { description: nullIfEmpty(data.description) }
          : {}),
        ...(data.milestoneId !== undefined
          ? { milestoneId: data.milestoneId || null }
          : {}),
        ...(data.ownerId !== undefined
          ? { ownerId: data.ownerId || null }
          : {}),
        ...(data.priority !== undefined ? { priority: data.priority } : {}),
        ...(data.dueDate !== undefined
          ? { dueDate: data.dueDate || null }
          : {}),
        ...(data.visibleToClient !== undefined
          ? { visibleToClient: data.visibleToClient }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));

    if (milestoneChange) {
      await logActivity({
        actorId: user.id,
        companyId: scoped.project.companyId,
        projectId: scoped.project.id,
        entityType: "task",
        entityId: taskId,
        action: "task.milestone_changed",
        metadata: {
          title: scoped.task.title,
          from: milestoneChange.from,
          to: milestoneChange.to,
        },
      });
    }

    // Troca de responsável → avisa o novo dono da tarefa
    if (
      data.ownerId !== undefined &&
      (data.ownerId || null) !== scoped.task.ownerId
    ) {
      await notifyTaskAssigned({
        actorId: user.id,
        actorName: user.name,
        ownerId: data.ownerId || null,
        taskId,
        taskTitle: data.title ?? scoped.task.title,
        projectId: scoped.project.id,
        projectName: scoped.project.name,
      });
    }

    revalidateTask(taskId, scoped.project.id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateTaskStatus(
  taskId: string,
  statusId: string,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const scoped = await getScopedTask(user, taskId);
    if (!scoped) return { error: "Tarefa não encontrada." };
    const { task, project } = scoped;

    const [status] = await db
      .select()
      .from(taskStatuses)
      .where(eq(taskStatuses.id, statusId))
      .limit(1);
    if (!status) return { error: "Status não encontrado." };
    if (task.statusId === statusId) return { success: true };

    if (status.isFinal) {
      const { getBlockingTasks } = await import("@/lib/queries/tasks");
      const blocking = await getBlockingTasks(taskId);
      if (blocking.length > 0) {
        return {
          error: `Não é possível concluir esta tarefa. ${blocking.length} dependência(s) pendente(s): ${blocking.map((t) => t.title).join(", ")}`,
        };
      }
    }

    const [oldStatus] = task.statusId
      ? await db
          .select({ name: taskStatuses.name })
          .from(taskStatuses)
          .where(eq(taskStatuses.id, task.statusId))
          .limit(1)
      : [];

    await db
      .update(tasks)
      .set({
        statusId,
        completedAt: status.isFinal ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));

    await logActivity({
      actorId: user.id,
      companyId: project.companyId,
      projectId: project.id,
      entityType: "task",
      entityId: taskId,
      action: "task.status_changed",
      metadata: {
        title: task.title,
        from: oldStatus?.name ?? null,
        to: status.name,
      },
    });

    if (status.isFinal) {
      await logActivity({
        actorId: user.id,
        companyId: project.companyId,
        projectId: project.id,
        entityType: "task",
        entityId: taskId,
        action: "task.completed",
        metadata: { title: task.title },
      });
    }

    revalidateTask(taskId, project.id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─────────────────────────── Checklist ───────────────────────────

export async function addChecklistItem(
  taskId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const scoped = await getScopedTask(user, taskId);
    if (!scoped) return { error: "Tarefa não encontrada." };
    const { label, ownerId, dueDate } = checklistItemSchema.parse(input);

    const [max] = await db
      .select({
        value: sql<number>`coalesce(max(${taskChecklistItems.position}), -1)`,
      })
      .from(taskChecklistItems)
      .where(eq(taskChecklistItems.taskId, taskId));

    await db.insert(taskChecklistItems).values({
      taskId,
      label,
      ownerId: nullIfEmpty(ownerId),
      dueDate: nullIfEmpty(dueDate),
      position: max.value + 1,
    });

    revalidateTask(taskId, scoped.project.id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function toggleChecklistItem(itemId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");

    const [item] = await db
      .select()
      .from(taskChecklistItems)
      .where(eq(taskChecklistItems.id, itemId))
      .limit(1);
    if (!item) return { error: "Item não encontrado." };
    const scoped = await getScopedTask(user, item.taskId);
    if (!scoped) return { error: "Tarefa não encontrada." };

    await db
      .update(taskChecklistItems)
      .set({ done: sql`not ${taskChecklistItems.done}` })
      .where(eq(taskChecklistItems.id, itemId));

    revalidateTask(item.taskId, scoped.project.id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Edita a subtarefa: texto, responsável e prazo. */
export async function updateChecklistItem(
  itemId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const data = checklistItemUpdateSchema.parse(input);

    const [item] = await db
      .select()
      .from(taskChecklistItems)
      .where(eq(taskChecklistItems.id, itemId))
      .limit(1);
    if (!item) return { error: "Item não encontrado." };
    const scoped = await getScopedTask(user, item.taskId);
    if (!scoped) return { error: "Tarefa não encontrada." };

    await db
      .update(taskChecklistItems)
      .set({
        ...(data.label !== undefined && { label: data.label }),
        ...(data.ownerId !== undefined && { ownerId: nullIfEmpty(data.ownerId) }),
        ...(data.dueDate !== undefined && { dueDate: nullIfEmpty(data.dueDate) }),
      })
      .where(eq(taskChecklistItems.id, itemId));

    revalidateTask(item.taskId, scoped.project.id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteChecklistItem(itemId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");

    const [item] = await db
      .select()
      .from(taskChecklistItems)
      .where(eq(taskChecklistItems.id, itemId))
      .limit(1);
    if (!item) return { error: "Item não encontrado." };
    const scoped = await getScopedTask(user, item.taskId);
    if (!scoped) return { error: "Tarefa não encontrada." };

    await db
      .delete(taskChecklistItems)
      .where(eq(taskChecklistItems.id, itemId));

    revalidateTask(item.taskId, scoped.project.id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Exclui a tarefa: checklist, comentários e anexos (registro) vão em cascade;
 * demandas vinculadas são desvinculadas; arquivos dos anexos saem do storage
 * (melhor esforço). A equipe com acesso ao projeto pode excluir.
 */
export async function deleteTask(taskId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");

    const scoped = await getScopedTask(user, taskId);
    if (!scoped) return { error: "Tarefa não encontrada." };
    const { task, project } = scoped;

    // Chaves dos anexos para limpar o storage depois da exclusão
    const attachmentRows = await db
      .select({ fileKey: attachments.fileKey })
      .from(attachments)
      .where(eq(attachments.taskId, taskId));

    await db.transaction(async (tx) => {
      // Demandas convertidas nesta tarefa ficam sem vínculo (coluna sem FK)
      await tx
        .update(demands)
        .set({ taskId: null })
        .where(eq(demands.taskId, taskId));
      await tx.delete(tasks).where(eq(tasks.id, taskId));
    });

    // Arquivos locais dos anexos (blob guarda URL pública — nada a remover)
    for (const row of attachmentRows) {
      if (!/^https?:\/\//i.test(row.fileKey)) {
        await getStorage().delete(row.fileKey);
      }
    }

    await logActivity({
      actorId: user.id,
      companyId: project.companyId,
      projectId: project.id,
      entityType: "task",
      entityId: taskId,
      action: "task.deleted",
      metadata: { title: task.title },
    });

    revalidateTask(taskId, project.id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

const bulkUpdateSchema = z.object({
  taskIds: z.array(z.string().uuid()).min(1),
  statusId: z.string().uuid().optional(),
  ownerId: z.string().uuid().optional().nullable(),
  visibleToClient: z.boolean().optional(),
});

/**
 * Atualiza várias tarefas de uma vez (status, responsável e/ou visibilidade).
 * Só processa tarefas do escopo do usuário; aborta se alguma for inacessível.
 */
export async function bulkUpdateTasks(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const data = bulkUpdateSchema.parse(input);

    if (
      data.statusId === undefined &&
      data.ownerId === undefined &&
      data.visibleToClient === undefined
    ) {
      return { error: "Nenhuma alteração informada." };
    }

    const rows = await db
      .select({ task: tasks, project: projects })
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .where(inArray(tasks.id, data.taskIds));

    if (rows.length !== data.taskIds.length) {
      return { error: "Uma ou mais tarefas não foram encontradas." };
    }

    for (const { project } of rows) {
      await assertProjectAccess(user, project);
    }

    const status = data.statusId
      ? await db.select().from(taskStatuses).where(eq(taskStatuses.id, data.statusId)).then(([s]) => s)
      : null;
    if (data.statusId && !status) return { error: "Status não encontrado." };

    if (status?.isFinal) {
      const [blocker] = await db.select({ title: tasks.title }).from(taskDependencies)
        .innerJoin(tasks, eq(taskDependencies.dependsOnTaskId, tasks.id))
        .leftJoin(taskStatuses, eq(taskStatuses.id, tasks.statusId))
        .where(and(inArray(taskDependencies.taskId, data.taskIds),
          notInArray(tasks.id, data.taskIds), openTaskCondition)).limit(1);
      if (blocker) return { error: `Conclua a dependência "${blocker.title}" antes de finalizar as tarefas.` };
    }

    await db.transaction(async (tx) => {
      for (const { task, project } of rows) {
        const set: Partial<typeof tasks.$inferInsert> = { updatedAt: new Date() };
        if (data.statusId !== undefined) {
          set.statusId = data.statusId;
          set.completedAt = status?.isFinal ? new Date() : null;
        }
        if (data.ownerId !== undefined) set.ownerId = data.ownerId;
        if (data.visibleToClient !== undefined) set.visibleToClient = data.visibleToClient;

        await tx.update(tasks).set(set).where(eq(tasks.id, task.id));

        if (data.statusId !== undefined && data.statusId !== task.statusId) {
          const [oldStatus] = task.statusId
            ? await tx
                .select({ name: taskStatuses.name })
                .from(taskStatuses)
                .where(eq(taskStatuses.id, task.statusId))
                .limit(1)
            : [];

          await tx.insert(activities).values({
            actorId: user.id,
            companyId: project.companyId,
            projectId: project.id,
            entityType: "task",
            entityId: task.id,
            action: "task.status_changed",
            metadata: {
              title: task.title,
              from: oldStatus?.name ?? null,
              to: status?.name ?? null,
            },
          });

          if (status?.isFinal) {
            await tx.insert(activities).values({
              actorId: user.id,
              companyId: project.companyId,
              projectId: project.id,
              entityType: "task",
              entityId: task.id,
              action: "task.completed",
              metadata: { title: task.title },
            });
          }
        }

        if (
          data.ownerId !== undefined &&
          (data.ownerId || null) !== task.ownerId
        ) {
          await notifyTaskAssigned({
            actorId: user.id,
            actorName: user.name,
            ownerId: data.ownerId || null,
            taskId: task.id,
            taskTitle: task.title,
            projectId: project.id,
            projectName: project.name,
          });
        }
      }
    });

    revalidatePath("/admin/tarefas");
    for (const { task, project } of rows) {
      revalidatePath(`/admin/tarefas/${task.id}`);
      revalidatePath(`/admin/projetos/${project.id}`);
    }
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Exclui várias tarefas de uma vez.
 * Só processa tarefas do escopo do usuário; aborta se alguma for inacessível.
 */
export async function bulkDeleteTasks(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const { taskIds } = z.object({ taskIds: z.array(z.string().uuid()).min(1) }).parse(input);

    const rows = await db
      .select({ task: tasks, project: projects })
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .where(inArray(tasks.id, taskIds));

    if (rows.length !== taskIds.length) {
      return { error: "Uma ou mais tarefas não foram encontradas." };
    }

    for (const { project } of rows) {
      await assertProjectAccess(user, project);
    }

    const attachmentRows = await db
      .select({ fileKey: attachments.fileKey, taskId: attachments.taskId })
      .from(attachments)
      .where(inArray(attachments.taskId, taskIds));

    await db.transaction(async (tx) => {
      await tx.update(demands).set({ taskId: null }).where(inArray(demands.taskId, taskIds));
      await tx.delete(tasks).where(inArray(tasks.id, taskIds));
    });

    for (const row of attachmentRows) {
      if (!/^https?:\/\//i.test(row.fileKey)) {
        await getStorage().delete(row.fileKey);
      }
    }

    for (const { task, project } of rows) {
      await logActivity({
        actorId: user.id,
        companyId: project.companyId,
        projectId: project.id,
        entityType: "task",
        entityId: task.id,
        action: "task.deleted",
        metadata: { title: task.title },
      });
    }

    revalidatePath("/admin/tarefas");
    for (const { task, project } of rows) {
      revalidatePath(`/admin/tarefas/${task.id}`);
      revalidatePath(`/admin/projetos/${project.id}`);
    }
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Adiciona uma dependência entre tarefas do mesmo projeto.
 * `taskId` só poderá ser concluída após `dependsOnTaskId`.
 */
export async function addTaskDependency(
  taskId: string,
  dependsOnTaskId: string,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    if (taskId === dependsOnTaskId) {
      return { error: "Uma tarefa não pode depender dela mesma." };
    }

    const [taskRow, dependsRow] = await Promise.all([
      getScopedTask(user, taskId),
      getScopedTask(user, dependsOnTaskId),
    ]);
    if (!taskRow || !dependsRow) {
      return { error: "Tarefa não encontrada." };
    }
    if (taskRow.project.id !== dependsRow.project.id) {
      return { error: "As tarefas devem pertencer ao mesmo projeto." };
    }

    const added = await db.transaction(async (tx) => {
      // Serializa edições do grafo para impedir ciclos em inclusões simultâneas.
      await tx.select({ id: projects.id }).from(projects)
        .where(eq(projects.id, taskRow.project.id)).for("update");
      const cycle = await tx.execute(sql`
        WITH RECURSIVE dependencies(id) AS (
          SELECT ${dependsOnTaskId}::uuid
          UNION
          SELECT d.depends_on_task_id FROM task_dependencies d
          JOIN dependencies previous ON d.task_id = previous.id
        )
        SELECT id FROM dependencies WHERE id = ${taskId}::uuid
      `);
      if (cycle.rows.length) return false;
      await tx.insert(taskDependencies).values({ taskId, dependsOnTaskId }).onConflictDoNothing();
      return true;
    });
    if (!added) return { error: "Esta dependência criaria um ciclo entre tarefas." };
    revalidatePath(`/admin/tarefas/${taskId}`);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Remove uma dependência entre tarefas. */
export async function removeTaskDependency(
  taskId: string,
  dependsOnTaskId: string,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const scoped = await getScopedTask(user, taskId);
    if (!scoped) return { error: "Tarefa não encontrada." };

    await db
      .delete(taskDependencies)
      .where(
        and(
          eq(taskDependencies.taskId, taskId),
          eq(taskDependencies.dependsOnTaskId, dependsOnTaskId),
        )!,
      );
    revalidatePath(`/admin/tarefas/${taskId}`);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─────────────────────────── Tarefas recorrentes ───────────────────────────

export async function createTaskRecurrence(
  projectId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const data = taskRecurrenceSchema.parse(input);

    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) return { error: "Projeto não encontrado." };
    await assertProjectAccess(user, project);

    if (data.endDate && data.startDate > data.endDate) {
      return { error: "Data de início não pode ser posterior à data de término." };
    }

    if (!(await milestoneBelongsToProject(projectId, data.milestoneId))) {
      return { error: "Etapa não encontrada neste projeto." };
    }
    const statusId = data.statusId || null;

    const [rule] = await db
      .insert(taskRecurrenceRules)
      .values({
        projectId,
        milestoneId: data.milestoneId || null,
        title: data.title,
        description: nullIfEmpty(data.description),
        ownerId: data.ownerId || null,
        priority: data.priority,
        statusId,
        visibleToClient: data.visibleToClient,
        createdBy: user.id,
        frequency: data.frequency,
        startDate: data.startDate,
        endDate: data.endDate || null,
      })
      .returning({ id: taskRecurrenceRules.id });

    await logActivity({
      actorId: user.id,
      companyId: project.companyId,
      projectId,
      entityType: "task_recurrence",
      entityId: rule.id,
      action: "task_recurrence.created",
      metadata: { title: data.title, frequency: data.frequency },
    });

    // Gera a primeira ocorrência se o início já for hoje ou anterior
    const today = businessToday();
    if (data.startDate <= today) {
      await generateRecurrenceOccurrences(rule.id, today);
    }

    revalidatePath(`/admin/projetos/${projectId}`);
    return { success: true, id: rule.id };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateTaskRecurrence(
  ruleId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const data = taskRecurrenceSchema.partial().extend({ active: z.literal(false).optional() }).parse(input);

    const [rule] = await db
      .select()
      .from(taskRecurrenceRules)
      .innerJoin(projects, eq(taskRecurrenceRules.projectId, projects.id))
      .where(eq(taskRecurrenceRules.id, ruleId))
      .limit(1);
    if (!rule) return { error: "Regra de recorrência não encontrada." };
    await assertProjectAccess(user, rule.projects);

    if (!(await milestoneBelongsToProject(rule.projects.id, data.milestoneId))) {
      return { error: "Etapa não encontrada neste projeto." };
    }
    const startDate = data.startDate ?? rule.task_recurrence_rules.startDate;
    const endDate = data.endDate === "" ? null : (data.endDate ?? rule.task_recurrence_rules.endDate);
    if (startDate && endDate && startDate > endDate) {
      return { error: "Data de início não pode ser posterior à data de término." };
    }

    await db
      .update(taskRecurrenceRules)
      .set({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined
          ? { description: nullIfEmpty(data.description) }
          : {}),
        ...(data.milestoneId !== undefined
          ? { milestoneId: data.milestoneId || null }
          : {}),
        ...(data.ownerId !== undefined ? { ownerId: data.ownerId || null } : {}),
        ...(data.priority !== undefined ? { priority: data.priority } : {}),
        ...(data.statusId !== undefined ? { statusId: data.statusId || null } : {}),
        ...(data.visibleToClient !== undefined
          ? { visibleToClient: data.visibleToClient }
          : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        ...(data.frequency !== undefined ? { frequency: data.frequency } : {}),
        ...(data.startDate !== undefined ? { startDate: data.startDate } : {}),
        ...(endDate !== undefined ? { endDate } : {}),
        updatedAt: new Date(),
      })
      .where(eq(taskRecurrenceRules.id, ruleId));

    revalidatePath(`/admin/projetos/${rule.task_recurrence_rules.projectId}`);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteTaskRecurrence(ruleId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");

    const [rule] = await db
      .select()
      .from(taskRecurrenceRules)
      .innerJoin(projects, eq(taskRecurrenceRules.projectId, projects.id))
      .where(eq(taskRecurrenceRules.id, ruleId))
      .limit(1);
    if (!rule) return { error: "Regra de recorrência não encontrada." };
    await assertProjectAccess(user, rule.projects);

    await db.delete(taskRecurrenceRules).where(eq(taskRecurrenceRules.id, ruleId));

    revalidatePath(`/admin/projetos/${rule.task_recurrence_rules.projectId}`);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

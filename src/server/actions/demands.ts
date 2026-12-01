"use server";

import { requireTeamModule } from "@/lib/access/module-guard";
import { and, asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  assertCompanyAccess,
  requireSuperAdmin,
  requireUser,
  type SessionUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { lockTaskProject, validateTaskAssignees, insertExtraTaskAssignees } from "@/lib/tasks/assignees";
import { isDemandClosed } from "@/lib/demand-sla";
import { db } from "@/lib/db";
import {
  attachments,
  demands,
  milestones,
  projects,
  taskStatuses,
  tasks,
  type Demand,
} from "@/lib/db/schema";
import {
  allocateQuota,
  computeProjectPlanBalance,
  getPlanIdCoveringProject,
  PaymentPendingError,
  paymentPendingMessage,
  QuotaExceededError,
  quotaExceededMessage,
  releaseQuotaForDemand,
  updateQuotaKindForDemand,
  updateQuotaProjectForDemand,
  usageKindForCategory,
} from "@/lib/queries/maintenance";
import { getStorage } from "@/lib/storage";
import {
  convertDemandSchema,
  demandStatusLabels,
  demandStatusUpdateSchema,
  demandUpdateSchema,
} from "@/lib/validations/demand";
import { clientUsersOfCompany, emailNotificationRecipients, queueTaskAssignment, deliverTaskAssignment, notifyUsers, queueNotifications, teamUsersOfCompany } from "@/lib/notifications";
import { actionError, type ActionResult } from "@/server/actions/utils";

/** Demanda existente + acesso garantido à empresa dela. */
async function getScopedDemand(user: SessionUser, demandId: string) {
  const [demand] = await db
    .select()
    .from(demands)
    .where(eq(demands.id, demandId))
    .limit(1);
  if (!demand) return null;
  await assertCompanyAccess(user, demand.companyId);
  return demand;
}

function revalidateDemand(companyId: string, demandId?: string) {
  revalidatePath("/admin/demandas");
  revalidatePath("/portal/demandas");
  revalidatePath("/portal/dashboard");
  revalidatePath("/admin/dashboard");
  if (demandId) {
    revalidatePath(`/admin/demandas/${demandId}`);
    revalidatePath(`/portal/demandas/${demandId}`);
  }
  revalidatePath(`/admin/clientes/${companyId}`);
}

export async function updateDemandStatus(
  demandId: string,
  status: Demand["status"],
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "demandas");
    const demand = await getScopedDemand(user, demandId);
    if (!demand) return { error: "Demanda não encontrada." };
    demandStatusUpdateSchema.parse({ status });
    if (demand.status === status) return { success: true };

    const now = new Date();
    const reopening = isDemandClosed(demand.status) && !isDemandClosed(status);
    const changed = await db.update(demands).set({
      status,
      updatedAt: now,
      resolvedAt: status === "concluida" ? now : null,
      closeWarningAt: null,
      ...(reopening && { resolutionStartedAt: now, resolutionAlerted: false, satisfaction: null }),
    }).where(and(eq(demands.id, demandId), eq(demands.status, demand.status))).returning({ id: demands.id });
    if (!changed.length) return { error: "A demanda foi alterada. Atualize a página e tente novamente." };

    // Demanda recusada devolve a cota do plano de manutenção (idempotente)
    if (status === "recusada") await releaseQuotaForDemand(demandId);

    await logActivity({
      actorId: user.id,
      companyId: demand.companyId,
      entityType: "demand",
      entityId: demandId,
      action: "demand.status_changed",
      metadata: {
        title: demand.title,
        from: demandStatusLabels[demand.status],
        to: demandStatusLabels[status],
      },
    });

    // Mudança de status pela equipe → avisa os clientes da empresa
    const recipients = await clientUsersOfCompany(demand.companyId);
    await notifyUsers(recipients, {
      type: "demand.status",
      title: `Demanda "${demand.title}": ${demandStatusLabels[status]}`,
      body: `Status alterado de "${demandStatusLabels[demand.status]}" para "${demandStatusLabels[status]}".`,
      href: `/portal/demandas/${demandId}`,
    });

    revalidateDemand(demand.companyId, demandId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function assignDemand(demandId: string, assigneeId: string | null): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "demandas");
    const demand = await getScopedDemand(user, demandId);
    if (!demand) return { error: "Demanda não encontrada." };
    const notice = { type: "demand.assigned", title: "Demanda atribuída a você", body: demand.title, href: `/admin/demandas/${demandId}` };
    const saved = await db.transaction(async (tx) => {
      if (assigneeId !== null && !(await teamUsersOfCompany(demand.companyId, tx)).includes(assigneeId)) {
        return { error: "Escolha alguém da equipe com acesso à empresa." };
      }
      const changed = await tx.update(demands).set({
        assigneeId, responseAlerted: false, resolutionAlerted: false, updatedAt: new Date(),
      }).where(and(eq(demands.id, demandId), sql`${demands.assigneeId} IS DISTINCT FROM ${assigneeId}::uuid`))
        .returning({ id: demands.id });
      const recipients = changed.length && assigneeId && assigneeId !== user.id ? [assigneeId] : [];
      return { emails: await queueNotifications(tx, recipients, notice) };
    });
    if (saved.error) return { error: saved.error };
    await emailNotificationRecipients(saved.emails ?? [], notice);
    revalidateDemand(demand.companyId, demandId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Converte a demanda em tarefa da equipe (origin: demanda_cliente). */
export async function convertDemandToTask(
  demandId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "demandas");
    requireTeamModule(user, "tarefas");
    const demand = await getScopedDemand(user, demandId);
    if (!demand) return { error: "Demanda não encontrada." };
    if (demand.taskId) {
      return { error: "Esta demanda já foi convertida em tarefa." };
    }
    const data = convertDemandSchema.parse(input);

    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, data.projectId))
      .limit(1);
    if (!project) return { error: "Projeto não encontrado." };
    if (project.companyId !== demand.companyId) {
      return { error: "O projeto precisa ser da mesma empresa da demanda." };
    }

    if (data.milestoneId) {
      const [milestone] = await db
        .select({ id: milestones.id, projectId: milestones.projectId })
        .from(milestones)
        .where(eq(milestones.id, data.milestoneId))
        .limit(1);
      if (!milestone) return { error: "Etapa não encontrada." };
      if (milestone.projectId !== project.id) {
        return { error: "A etapa não pertence ao projeto selecionado." };
      }
    }

    // Primeiro status ativo pela ordem (mesma regra de createTask)
    const [firstStatus] = await db
      .select({ id: taskStatuses.id })
      .from(taskStatuses)
      .where(eq(taskStatuses.active, true))
      .orderBy(asc(taskStatuses.position))
      .limit(1);

    const ids = [...new Set(data.assigneeIds ?? (data.ownerId ? [data.ownerId] : []))];
    const created = await db.transaction(async (tx) => {
      const target = await lockTaskProject(tx, user, project.id);
      const [current] = await tx.select().from(demands).where(eq(demands.id, demandId)).for("update");
      if (!current || current.taskId || current.companyId !== target.companyId) return null;
      await validateTaskAssignees(tx, target, ids);
      const [task] = await tx.insert(tasks).values({
        projectId: project.id,
        milestoneId: data.milestoneId || null,
        title: current.title,
        description: current.description,
        ownerId: ids[0] ?? null,
        priority: current.priority,
        statusId: firstStatus?.id ?? null,
        origin: "demanda_cliente",
        createdBy: user.id,
      }).returning({ id: tasks.id });
      await insertExtraTaskAssignees(tx, task.id, ids);
      await tx.update(attachments).set({ taskId: task.id, demandId: null }).where(eq(attachments.demandId, demandId));
      await tx.update(demands).set({ taskId: task.id, status: "em_andamento", resolvedAt: null, closeWarningAt: null,
        ...(isDemandClosed(current.status) && { resolutionStartedAt: new Date(), resolutionAlerted: false, satisfaction: null }),
        updatedAt: new Date() }).where(eq(demands.id, demandId));
      const notice = await queueTaskAssignment(tx, {
        actorId: user.id, actorName: user.name, taskId: task.id, taskTitle: current.title,
        projectId: target.id, projectName: target.name, addedOwnerIds: ids,
      });
      return { id: task.id, notice };
    });
    if (!created) return { error: "A demanda já foi convertida ou removida." };

    await logActivity({
      actorId: user.id,
      companyId: demand.companyId,
      projectId: project.id,
      entityType: "demand",
      entityId: demandId,
      action: "demand.converted",
      metadata: {
        title: demand.title,
        project: project.name,
        taskId: created.id,
        taskTitle: demand.title,
      },
    });

    // O cliente recebe o link da tarefa e mantém acesso à conversa da demanda.
    const recipients = await clientUsersOfCompany(demand.companyId);
    await notifyUsers(recipients, {
      type: "demand.converted",
      title: `Demanda virou tarefa: "${demand.title}"`,
      body: `A equipe converteu sua demanda na tarefa "${demand.title}" do projeto "${project.name}".`,
      href: `/portal/projetos/${project.id}/tarefas/${created.id}`,
    });

    await deliverTaskAssignment(created.notice);
    revalidatePath("/admin/agenda");

    revalidateDemand(demand.companyId, demandId);
    revalidatePath(`/portal/projetos/${project.id}`);
    revalidatePath("/admin/tarefas");
    revalidatePath(`/admin/tarefas/${created.id}`);
    revalidatePath(`/admin/projetos/${project.id}`);
    return { success: true, id: created.id };
  } catch (error) {
    return actionError(error);
  }
}

/** Edição da demanda (somente super_admin): título, descrição, categoria, prioridade e projeto. */
export async function updateDemand(
  demandId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = demandUpdateSchema.parse(input);

    const [demand] = await db
      .select()
      .from(demands)
      .where(eq(demands.id, demandId))
      .limit(1);
    if (!demand) return { error: "Demanda não encontrada." };

    const projectId = data.projectId || null;
    if (projectId) {
      const [project] = await db
        .select({ companyId: projects.companyId })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!project) return { error: "Projeto não encontrado." };
      if (project.companyId !== demand.companyId) {
        return { error: "O projeto precisa ser da mesma empresa da demanda." };
      }
    }

    // Cota do plano ao mudar de projeto: se origem e destino estão cobertos
    // pela MESMA instância (active/pending_payment), a cota acompanha a
    // demanda (pool é da empresa). Destino coberto por OUTRA instância →
    // estorna na origem e consome no destino pela mesma via da criação de
    // demanda (inadimplência e cota insuficiente bloqueiam a mudança, sem
    // furo de cota grátis). Destino sem plano → só estorna.
    const projectChanged = projectId !== demand.projectId;
    let samePlanMove = false;
    const kind = usageKindForCategory(data.category);
    if (projectChanged) {
      const [fromPlan, toPlan] = await Promise.all([
        demand.projectId
          ? getPlanIdCoveringProject(demand.projectId)
          : Promise.resolve(null),
        projectId
          ? getPlanIdCoveringProject(projectId)
          : Promise.resolve(null),
      ]);
      samePlanMove = Boolean(fromPlan && fromPlan === toPlan && projectId);
      if (!samePlanMove) {
        if (projectId && toPlan) {
          // Valida o destino ANTES de estornar: sem saldo ou inadimplente,
          // aborta sem mexer na demanda nem na cota da origem
          const balance = await computeProjectPlanBalance(projectId);
          if (balance) {
            if (balance.status !== "active") throw new PaymentPendingError();
            if (balance.available[kind] <= 0) {
              throw new QuotaExceededError(kind);
            }
          }
        }
        await releaseQuotaForDemand(demandId);
        if (projectId && toPlan) {
          const allocation = await allocateQuota(db, projectId, kind, demandId);
          if (allocation === "quota_exceeded") {
            throw new QuotaExceededError(kind);
          }
          if (allocation === "payment_pending") throw new PaymentPendingError();
        }
      }
    }

    await db
      .update(demands)
      .set({
        title: data.title,
        description: data.description,
        category: data.category,
        priority: data.priority,
        projectId,
        updatedAt: new Date(),
      })
      .where(eq(demands.id, demandId));

    // Mesma instância → a cota acompanha a demanda para o projeto novo.
    // Sem mudança de projeto, só mudou a categoria → ajusta o tipo.
    if (samePlanMove && projectId) {
      await updateQuotaProjectForDemand(demandId, projectId);
      if (data.category !== demand.category) {
        await updateQuotaKindForDemand(demandId, kind);
      }
    } else if (!projectChanged && data.category !== demand.category) {
      await updateQuotaKindForDemand(demandId, kind);
    }

    await logActivity({
      actorId: user.id,
      companyId: demand.companyId,
      entityType: "demand",
      entityId: demandId,
      action: "demand.updated",
      metadata: { title: data.title },
    });

    revalidateDemand(demand.companyId, demandId);
    revalidatePath("/portal/demandas");
    return { success: true, id: demandId };
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      return { error: quotaExceededMessage(error.kind) };
    }
    if (error instanceof PaymentPendingError) {
      return { error: paymentPendingMessage() };
    }
    return actionError(error);
  }
}

/**
 * Exclusão da demanda (somente super_admin), junto com os anexos.
 * Se a demanda já foi convertida, a tarefa vinculada é mantida.
 */
export async function deleteDemand(demandId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);

    const [demand] = await db
      .select()
      .from(demands)
      .where(eq(demands.id, demandId))
      .limit(1);
    if (!demand) return { error: "Demanda não encontrada." };

    // Anexos: remove os arquivos do storage (best-effort) e os registros
    const demandAttachments = await db
      .select()
      .from(attachments)
      .where(eq(attachments.demandId, demandId));
    await db.delete(attachments).where(eq(attachments.demandId, demandId));
    const storage = getStorage();
    await Promise.allSettled(
      demandAttachments.map((a) => storage.delete(a.fileKey)),
    );

    await db.delete(demands).where(eq(demands.id, demandId));

    // Exclusão devolve a cota do plano de manutenção (idempotente)
    await releaseQuotaForDemand(demandId);

    await logActivity({
      actorId: user.id,
      companyId: demand.companyId,
      entityType: "demand",
      entityId: demandId,
      action: "demand.deleted",
      metadata: { title: demand.title },
    });

    revalidateDemand(demand.companyId, demandId);
    revalidatePath("/portal/demandas");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

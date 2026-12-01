"use server";

import { closeRunningTimer } from "@/lib/close-running-timer";
import { hasTeamModule } from "@/lib/access/team-modules";
import { assertPortfolioCompany, lockTeamPortfolio } from "@/lib/access/team-write";
import { requireTeamModule } from "@/lib/access/module-guard";
import { and, asc, eq, inArray, isNull, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  assertProjectAccess,
  ForbiddenError,
  requireTeam,
  requireUser,
  type SessionUser,
} from "@/lib/access/permissions";
import { AsaasError } from "@/lib/asaas/client";
import { db } from "@/lib/db";
import { charges, projectMembers, projects, tasks, timeEntries } from "@/lib/db/schema";
import { submitReservedCharge } from "@/lib/finance/create-charge";
import { parseCurrencyToCents } from "@/lib/validations/quote";
import {
  chargeFromTimeSchema,
  minutesToValueCents,
  parseDuration,
  timeEntrySchema,
} from "@/lib/validations/time";
import { actionError, nullIfEmpty, type ActionResult } from "@/server/actions/utils";

function revalidateTime(projectId: string, taskId?: string | null) {
  revalidatePath("/admin", "layout"); // cronômetro no topo
  revalidatePath(`/admin/projetos/${projectId}`);
  revalidatePath("/admin/tarefas");
  if (taskId) revalidatePath(`/admin/tarefas/${taskId}`);
}

async function scopedTask(user: SessionUser, taskId: string) {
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

/** Inicia o cronômetro na tarefa (encerra o anterior, se houver). */
export async function startTimer(taskId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "tarefas");
    const result = await db.transaction(async tx => {
      const account = await lockTeamPortfolio(tx, user, "tarefas", "update");
      const [task] = await tx.select({ projectId: tasks.projectId, companyId: projects.companyId })
        .from(tasks).innerJoin(projects, eq(tasks.projectId, projects.id)).where(eq(tasks.id, taskId))
        .for("share", { of: [tasks, projects] });
      if (!task) return null;
      if (account.role !== "super_admin" && !account.companyIds.includes(task.companyId)) {
        const [member] = account.mode === "legacy"
          ? await tx.select({ id: projectMembers.id }).from(projectMembers)
            .where(and(eq(projectMembers.userId, user.id), eq(projectMembers.projectId, task.projectId))).for("share")
          : [];
        if (!member) throw new ForbiddenError();
      }

      const previous = await closeRunningTimer(user.id, tx);
      const [entry] = await tx.insert(timeEntries).values({
        projectId: task.projectId, taskId, userId: user.id, startedAt: new Date(),
      }).returning({ id: timeEntries.id });
      return { previous, entry, projectId: task.projectId };
    });
    if (!result) return { error: "Tarefa não encontrada." };
    const { entry, previous } = result;
    if (previous) revalidateTime(previous.projectId, previous.taskId);
    revalidateTime(result.projectId, taskId);
    return { success: true, id: entry.id };
  } catch (error) {
    return actionError(error);
  }
}

/** Para o cronômetro em andamento. */
export async function stopTimer(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const running = await closeRunningTimer(user.id);
    if (running) revalidateTime(running.projectId, running.taskId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Lançamento manual (data + duração). */
export async function addTimeEntry(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const data = timeEntrySchema.parse(input);
    const minutes = parseDuration(data.duration)!;

    let projectId = data.projectId;
    const taskId = nullIfEmpty(data.taskId);
    requireTeamModule(user, taskId ? "tarefas" : "projetos");
    if (taskId) {
      const row = await scopedTask(user, taskId);
      if (!row) return { error: "Tarefa não encontrada." };
      projectId = row.project.id;
    } else {
      const [project] = await db
        .select({ id: projects.id, companyId: projects.companyId })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!project) return { error: "Projeto não encontrado." };
      await assertProjectAccess(user, project);
    }

    // Registra às 09:00 (horário de Brasília) do dia informado
    const startedAt = new Date(`${data.date}T09:00:00-03:00`);
    const endedAt = new Date(startedAt.getTime() + minutes * 60000);

    const [entry] = await db
      .insert(timeEntries)
      .values({
        projectId,
        taskId,
        userId: user.id,
        startedAt,
        endedAt,
        minutes,
        note: nullIfEmpty(data.note),
        billable: data.billable,
      })
      .returning({ id: timeEntries.id });

    revalidateTime(projectId, taskId);
    return { success: true, id: entry.id };
  } catch (error) {
    return actionError(error);
  }
}

async function scopedEntry(user: SessionUser, entryId: string) {
  const [row] = await db
    .select({ entry: timeEntries, project: projects })
    .from(timeEntries)
    .innerJoin(projects, eq(timeEntries.projectId, projects.id))
    .where(eq(timeEntries.id, entryId))
    .limit(1);
  if (!row) return null;
  await assertProjectAccess(user, row.project);
  requireTeamModule(user, row.entry.taskId ? "tarefas" : "projetos");
  // Cada pessoa mexe nas próprias horas; super admin em todas
  if (user.role !== "super_admin" && row.entry.userId !== user.id) return null;
  return row;
}

/** Marca/desmarca como faturável (só horas ainda não cobradas). */
export async function toggleTimeEntryBillable(entryId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const row = await scopedEntry(user, entryId);
    if (!row) return { error: "Lançamento não encontrado." };
    if (row.entry.chargeId) return { error: "Estas horas já foram cobradas." };

    const [updated] = await db.update(timeEntries)
      .set({ billable: !row.entry.billable })
      .where(and(eq(timeEntries.id, entryId), isNull(timeEntries.chargeId), isNotNull(timeEntries.endedAt)))
      .returning({ id: timeEntries.id });
    if (!updated) return { error: "Somente horas finalizadas e ainda não cobradas podem ser alteradas." };

    revalidateTime(row.project.id, row.entry.taskId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteTimeEntry(entryId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const row = await scopedEntry(user, entryId);
    if (!row) return { error: "Lançamento não encontrado." };
    if (row.entry.chargeId) {
      return { error: "Estas horas já foram cobradas. Cancele a cobrança antes." };
    }

    const [deleted] = await db.delete(timeEntries)
      .where(and(eq(timeEntries.id, entryId), isNull(timeEntries.chargeId), isNotNull(timeEntries.endedAt)))
      .returning({ id: timeEntries.id });
    if (!deleted) return { error: "Somente horas finalizadas e ainda não cobradas podem ser excluídas." };
    revalidateTime(row.project.id, row.entry.taskId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Gera uma cobrança (Asaas) a partir das horas faturáveis selecionadas e
 * vincula os lançamentos a ela. O valor da hora informado vira o padrão do
 * projeto.
 */
export async function createChargeFromTime(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "financeiro");
    const data = chargeFromTimeSchema.parse(input);
    const rateCents = parseCurrencyToCents(data.rate);
    if (rateCents === null || rateCents <= 0) {
      return { error: "Valor da hora inválido (ex.: 150,00)." };
    }

    // Reserva as horas antes do POST externo. Seleções sobrepostas aguardam o
    // mesmo lock e reavaliam o vínculo após o commit da primeira requisição.
    const reservation = await db.transaction(async (tx) => {
      const account = await lockTeamPortfolio(tx, user, "financeiro");
      const [project] = await tx.select({ id: projects.id, companyId: projects.companyId, hourlyRateCents: projects.hourlyRateCents })
        .from(projects).where(eq(projects.id, data.projectId)).for("share");
      if (!project) return { error: "Projeto não encontrado." } as const;
      if (data.fromFinance) {
        assertPortfolioCompany(account, project.companyId);
      } else {
        if (!hasTeamModule(account, "projetos")) throw new ForbiddenError();
        if (account.role !== "super_admin" && !account.companyIds.includes(project.companyId)) {
          const [member] = account.mode === "legacy" ? await tx.select({ id: projectMembers.id }).from(projectMembers)
            .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, user.id))).for("share") : [];
          if (!member) throw new ForbiddenError();
        }
      }

      const entries = await tx.select({ minutes: timeEntries.minutes }).from(timeEntries)
        .where(and(
          eq(timeEntries.projectId, project.id),
          inArray(timeEntries.id, data.entryIds),
          eq(timeEntries.billable, true),
          isNotNull(timeEntries.endedAt),
          isNull(timeEntries.chargeId),
        ))
        .orderBy(asc(timeEntries.id))
        .for("update");
      if (entries.length !== data.entryIds.length) {
        return { error: "Algumas horas selecionadas já foram cobradas ou não são faturáveis. Atualize a página." } as const;
      }
      const minutes = entries.reduce((sum, entry) => sum + entry.minutes, 0);
      const valueCents = minutesToValueCents(minutes, rateCents);
      if (valueCents <= 0) return { error: "Valor da cobrança zerado." } as const;

      const [charge] = await tx.insert(charges).values({
        companyId: project.companyId,
        description: data.description,
        valueCents,
        billingType: data.billingType,
        dueDate: data.dueDate,
        createdBy: user.id,
      }).returning();
      await tx.update(timeEntries).set({ chargeId: charge.id })
        .where(inArray(timeEntries.id, data.entryIds));
      return { charge, project };
    });
    if ("error" in reservation && reservation.error) return { error: reservation.error };

    const { project } = reservation;
    const chargeId = await submitReservedCharge(reservation.charge);
    if (project.hourlyRateCents !== rateCents) {
      await db
        .update(projects)
        .set({ hourlyRateCents: rateCents })
        .where(eq(projects.id, project.id));
    }

    revalidatePath(`/admin/projetos/${project.id}`);
    revalidatePath("/admin/financeiro");
    revalidatePath("/admin/financeiro/horas");
    revalidatePath("/admin/dashboard");
    revalidatePath("/portal/financeiro");
    revalidatePath(`/admin/clientes/${project.companyId}`);
    return { success: true, id: chargeId };
  } catch (error) {
    if (error instanceof AsaasError) return { error: error.message };
    return actionError(error);
  }
}

"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  assertProjectAccess,
  requireTeam,
  requireUser,
  type SessionUser,
} from "@/lib/access/permissions";
import { AsaasError } from "@/lib/asaas/client";
import { db } from "@/lib/db";
import { projects, tasks, timeEntries } from "@/lib/db/schema";
import { createAsaasCharge } from "@/lib/finance/create-charge";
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

/** Fecha o cronômetro em andamento da pessoa (se houver). */
async function closeRunning(userId: string) {
  const [running] = await db
    .select()
    .from(timeEntries)
    .where(and(eq(timeEntries.userId, userId), isNull(timeEntries.endedAt)))
    .limit(1);
  if (!running) return null;
  const endedAt = new Date();
  const minutes = Math.max(
    1,
    Math.round((endedAt.getTime() - running.startedAt.getTime()) / 60000),
  );
  await db
    .update(timeEntries)
    .set({ endedAt, minutes })
    .where(eq(timeEntries.id, running.id));
  return running;
}

/** Inicia o cronômetro na tarefa (encerra o anterior, se houver). */
export async function startTimer(taskId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const row = await scopedTask(user, taskId);
    if (!row) return { error: "Tarefa não encontrada." };

    const previous = await closeRunning(user.id);
    const [entry] = await db
      .insert(timeEntries)
      .values({
        projectId: row.project.id,
        taskId,
        userId: user.id,
        startedAt: new Date(),
      })
      .returning({ id: timeEntries.id });

    if (previous) revalidateTime(previous.projectId, previous.taskId);
    revalidateTime(row.project.id, taskId);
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
    const running = await closeRunning(user.id);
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

    await db
      .update(timeEntries)
      .set({ billable: !row.entry.billable })
      .where(eq(timeEntries.id, entryId));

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

    await db.delete(timeEntries).where(eq(timeEntries.id, entryId));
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
    requireTeam(user);
    const data = chargeFromTimeSchema.parse(input);

    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, data.projectId))
      .limit(1);
    if (!project) return { error: "Projeto não encontrado." };
    await assertProjectAccess(user, project);

    const rateCents = parseCurrencyToCents(data.rate);
    if (rateCents === null || rateCents <= 0) {
      return { error: "Valor da hora inválido (ex.: 150,00)." };
    }

    const entries = await db
      .select()
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.projectId, project.id),
          inArray(timeEntries.id, data.entryIds),
        ),
      );
    const eligible = entries.filter(
      (e) => e.billable && e.endedAt && !e.chargeId,
    );
    if (eligible.length !== data.entryIds.length) {
      return {
        error: "Algumas horas selecionadas já foram cobradas ou não são faturáveis. Atualize a página.",
      };
    }

    const minutes = eligible.reduce((sum, e) => sum + e.minutes, 0);
    const valueCents = minutesToValueCents(minutes, rateCents);
    if (valueCents <= 0) return { error: "Valor da cobrança zerado." };

    const chargeId = await createAsaasCharge({
      companyId: project.companyId,
      description: data.description,
      valueCents,
      billingType: data.billingType,
      dueDate: data.dueDate,
      createdBy: user.id,
    });

    await db
      .update(timeEntries)
      .set({ chargeId })
      .where(inArray(timeEntries.id, eligible.map((e) => e.id)));
    if (project.hourlyRateCents !== rateCents) {
      await db
        .update(projects)
        .set({ hourlyRateCents: rateCents })
        .where(eq(projects.id, project.id));
    }

    revalidatePath(`/admin/projetos/${project.id}`);
    revalidatePath("/admin/financeiro");
    revalidatePath("/portal/financeiro");
    revalidatePath(`/admin/clientes/${project.companyId}`);
    return { success: true, id: chargeId };
  } catch (error) {
    if (error instanceof AsaasError) return { error: error.message };
    return actionError(error);
  }
}

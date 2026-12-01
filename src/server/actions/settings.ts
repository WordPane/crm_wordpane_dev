"use server";

import { asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { requireSuperAdmin, requireUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import {
  dealPipelines,
  dealStages,
  deals,
  projects,
  projectStatuses,
  tasks,
  taskStatuses,
} from "@/lib/db/schema";
import { DEFAULT_PIPELINE_ID } from "@/lib/deals/pipelines";
import { z } from "zod";
import { statusFormSchema } from "@/lib/validations/settings";
import { actionError, type ActionResult } from "@/server/actions/utils";

export type StatusKind = "project" | "task" | "deal";

const tables = {
  project: {
    statuses: projectStatuses,
    refs: projects,
    refColumn: projects.statusId,
    usage: "projeto(s)",
  },
  task: {
    statuses: taskStatuses,
    refs: tasks,
    refColumn: tasks.statusId,
    usage: "tarefa(s)",
  },
  deal: {
    statuses: dealStages,
    refs: deals,
    refColumn: deals.stageId,
    usage: "oportunidade(s)",
  },
} as const;

/** "Venda ganha" e a chance de fechar só existem nas etapas do funil. */
function wonField(
  kind: StatusKind,
  isWon: boolean | undefined,
  probability?: number,
) {
  if (kind !== "deal") return {};
  return {
    isWon: !!isWon,
    ...(probability !== undefined ? { probability } : {}),
  };
}

function revalidateSettings() {
  revalidatePath("/admin/configuracoes");
  revalidatePath("/admin/projetos");
  revalidatePath("/admin/tarefas");
  revalidatePath("/admin/vendas");
}

export async function createStatus(
  kind: StatusKind,
  input: unknown,
  pipelineId = DEFAULT_PIPELINE_ID,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = statusFormSchema.parse(input);
    const t = tables[kind];

    const [max] = await db
      .select({ value: sql<number>`coalesce(max(${t.statuses.position}), -1)` })
      .from(t.statuses)
      .where(kind === "deal" ? eq(dealStages.pipelineId, z.uuid().parse(pipelineId)) : undefined);

    await db.insert(t.statuses).values({
      name: data.name,
      color: data.color,
      isFinal: data.isFinal,
      active: data.active,
      position: max.value + 1,
      ...(kind === "deal" ? { pipelineId } : {}),
      ...wonField(
        kind,
        data.isWon,
        // Etapas finais: ganha = 100%, perdida = 0%
        data.isFinal ? (data.isWon ? 100 : 0) : data.probability,
      ),
    });

    revalidateSettings();
    return { success: true };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe um status com este nome.",
    });
  }
}

export async function updateStatus(
  kind: StatusKind,
  id: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = statusFormSchema.parse(input);
    const t = tables[kind];

    await db
      .update(t.statuses)
      .set({
        name: data.name,
        color: data.color,
        isFinal: data.isFinal,
        active: data.active,
        ...wonField(
          kind,
          data.isWon,
          // Etapas finais: ganha = 100%, perdida = 0%
          data.isFinal ? (data.isWon ? 100 : 0) : data.probability,
        ),
      })
      .where(eq(t.statuses.id, id));

    revalidateSettings();
    return { success: true };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe um status com este nome.",
    });
  }
}

export async function deleteStatus(
  kind: StatusKind,
  id: string,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const t = tables[kind];

    const [usage] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(t.refs)
      .where(eq(t.refColumn, id));

    if (usage.count > 0) {
      return {
        error: `Este status está em uso por ${usage.count} ${t.usage} e não pode ser excluído. Desative-o ou reatribua os itens antes.`,
      };
    }

    await db.delete(t.statuses).where(eq(t.statuses.id, id));

    revalidateSettings();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function moveStatus(
  kind: StatusKind,
  id: string,
  direction: "up" | "down",
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const t = tables[kind];

    const [stage] = kind === "deal" ? await db.select({ pipelineId: dealStages.pipelineId }).from(dealStages).where(eq(dealStages.id, id)) : [];
    if (kind === "deal" && !stage) return { error: "Etapa do funil não encontrada." };
    const all = await db
      .select({ id: t.statuses.id, position: t.statuses.position })
      .from(t.statuses)
      .where(stage ? eq(dealStages.pipelineId, stage.pipelineId) : undefined)
      .orderBy(asc(t.statuses.position), asc(t.statuses.name));

    const index = all.findIndex((s) => s.id === id);
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (index < 0 || targetIndex < 0 || targetIndex >= all.length) {
      return { success: true };
    }

    const current = all[index];
    const target = all[targetIndex];
    await db.transaction(async (tx) => {
      await tx
        .update(t.statuses)
        .set({ position: target.position })
        .where(eq(t.statuses.id, current.id));
      await tx
        .update(t.statuses)
        .set({ position: current.position })
        .where(eq(t.statuses.id, target.id));
    });

    revalidateSettings();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}


export async function createDealPipeline(input: unknown): Promise<ActionResult> {
  try {
    requireSuperAdmin(await requireUser());
    const name = z.string().trim().min(1, "Informe o nome do funil.").max(80).parse(input);
    const id = await db.transaction(async tx => {
      const [pipeline] = await tx.insert(dealPipelines).values({ name }).returning({ id: dealPipelines.id });
      await tx.insert(dealStages).values([
        { pipelineId: pipeline.id, name: "Novo", color: "#3b82f6", position: 0, probability: 10 },
        { pipelineId: pipeline.id, name: "Negociação", color: "#f59e0b", position: 1, probability: 50 },
        { pipelineId: pipeline.id, name: "Ganho", color: "#22c55e", position: 2, probability: 100, isFinal: true, isWon: true },
        { pipelineId: pipeline.id, name: "Perdido", color: "#ef4444", position: 3, isFinal: true },
      ]);
      return pipeline.id;
    });
    revalidateSettings();
    return { success: true, id };
  } catch (error) {
    return actionError(error, { uniqueMessage: "Já existe um funil com este nome." });
  }
}

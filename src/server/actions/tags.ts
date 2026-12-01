"use server";

import { hasTeamModule } from "@/lib/access/team-modules";
import { requireTeamModule } from "@/lib/access/module-guard";
import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  requireSuperAdmin,
  requireTeamCompanyAccess,
  requireUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { companyTags, dealTags, tags } from "@/lib/db/schema";
import { assertDealAccess } from "@/lib/queries/deals";
import { tagFormSchema } from "@/lib/validations/contact";
import { actionError, type ActionResult } from "@/server/actions/utils";

const tagIdsSchema = z.array(z.uuid()).max(30, "Máximo de 30 etiquetas.");

function revalidateTags() {
  revalidatePath("/admin/vendas");
  revalidatePath("/admin/clientes");
  revalidatePath("/admin/configuracoes");
}

const UNIQUE = { uniqueMessage: "Já existe uma etiqueta com este nome." };

/** Qualquer pessoa da equipe cria etiquetas ao marcar um item. */
export async function createTag(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    if (!hasTeamModule(user, "vendas")) requireTeamModule(user, "clientes");
    const data = tagFormSchema.parse(input);
    const [created] = await db
      .insert(tags)
      .values({ name: data.name, color: data.color })
      .returning({ id: tags.id });
    revalidateTags();
    return { success: true, id: created.id };
  } catch (error) {
    return actionError(error, UNIQUE);
  }
}

export async function updateTag(id: string, input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = tagFormSchema.parse(input);
    await db
      .update(tags)
      .set({ name: data.name, color: data.color })
      .where(eq(tags.id, id));
    revalidateTags();
    return { success: true };
  } catch (error) {
    return actionError(error, UNIQUE);
  }
}

/** Exclui a etiqueta e a remove de todos os itens. */
export async function deleteTag(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    await db.delete(tags).where(eq(tags.id, id));
    revalidateTags();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

async function existingTagIds(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: tags.id })
    .from(tags)
    .where(inArray(tags.id, ids));
  return rows.map((r) => r.id);
}

/** Substitui as etiquetas de uma oportunidade. */
export async function setDealTags(
  dealId: string,
  tagIds: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "vendas");
    await assertDealAccess(user, dealId);
    const ids = await existingTagIds([...new Set(tagIdsSchema.parse(tagIds))]);
    await db.transaction(async (tx) => {
      await tx.delete(dealTags).where(eq(dealTags.dealId, dealId));
      if (ids.length > 0) {
        await tx.insert(dealTags).values(ids.map((tagId) => ({ dealId, tagId })));
      }
    });
    revalidatePath("/admin/vendas");
    revalidatePath(`/admin/vendas/${dealId}`);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Substitui as etiquetas de um cliente. */
export async function setCompanyTags(
  companyId: string,
  tagIds: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "clientes");
    await requireTeamCompanyAccess(user, companyId);
    const ids = await existingTagIds([...new Set(tagIdsSchema.parse(tagIds))]);
    await db.transaction(async (tx) => {
      await tx.delete(companyTags).where(eq(companyTags.companyId, companyId));
      if (ids.length > 0) {
        await tx
          .insert(companyTags)
          .values(ids.map((tagId) => ({ companyId, tagId })));
      }
    });
    revalidatePath("/admin/clientes");
    revalidatePath(`/admin/clientes/${companyId}`);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

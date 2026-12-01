"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  ForbiddenError,
  requireSuperAdmin,
  requireTeam,
  requireTeamCompanyAccess,
  requireUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { db } from "@/lib/db";
import { demandMessages, demands, kbArticles, replyTemplates } from "@/lib/db/schema";
import { clientUsersOfCompany, notifyUsers, teamUsersOfCompany } from "@/lib/notifications";
import { isEmptyHtml, sanitizeArticleHtml, sanitizeCommentHtml } from "@/lib/rich-text";
import {
  demandMessageSchema,
  kbArticleSchema,
  replyTemplateSchema,
  slugify,
} from "@/lib/validations/support";
import { actionError, nullIfEmpty, type ActionResult } from "@/server/actions/utils";

function revalidateDemandThread(demandId: string, companyId: string) {
  revalidatePath(`/admin/demandas/${demandId}`);
  revalidatePath("/admin/demandas");
  revalidatePath(`/admin/clientes/${companyId}`);
  revalidatePath(`/portal/demandas/${demandId}`);
  revalidatePath("/portal/demandas");
}

/**
 * Mensagem na conversa da demanda.
 * - Equipe: pública (avisa os clientes da empresa) ou nota interna.
 * - Cliente: só pública, na própria empresa; avisa a equipe e reabre a
 *   demanda se ela estava concluída/recusada.
 */
export async function postDemandMessage(
  demandId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const data = demandMessageSchema.parse(input);
    const [demand] = await db.select().from(demands).where(eq(demands.id, demandId)).limit(1);
    if (!demand) return { error: "Demanda não encontrada." };

    const isClient = user.role === "client";
    if (isClient) {
      if (user.companyId !== demand.companyId) throw new ForbiddenError();
    } else {
      await requireTeamCompanyAccess(user, demand.companyId);
    }
    const internal = !isClient && data.internal === true;

    const body = sanitizeCommentHtml(data.body);
    if (isEmptyHtml(body)) return { error: "Escreva a mensagem." };

    const [created] = await db
      .insert(demandMessages)
      .values({ demandId, authorId: user.id, body, internal })
      .returning({ id: demandMessages.id });

    const reopen = isClient && (demand.status === "concluida" || demand.status === "recusada");
    await db
      .update(demands)
      .set({ updatedAt: new Date(), ...(reopen && { status: "em_analise" as const }) })
      .where(eq(demands.id, demandId));

    // Notas internas não entram no histórico (que pode aparecer para o cliente)
    if (!internal) {
      await logActivity({
        actorId: user.id,
        companyId: demand.companyId,
        entityType: "demand",
        entityId: demandId,
        action: "demand.message_added",
        metadata: { title: demand.title },
      });
    }

    if (isClient) {
      const team = await teamUsersOfCompany(demand.companyId);
      await notifyUsers(team, {
        type: "demand.message",
        title: `${user.name} respondeu "${demand.title}"${reopen ? " (reaberta)" : ""}`,
        body,
        bodyIsHtml: true,
        href: `/admin/demandas/${demandId}`,
      });
    } else if (!internal) {
      const clients = await clientUsersOfCompany(demand.companyId);
      await notifyUsers(
        clients.filter((id) => id !== user.id),
        {
          type: "demand.message",
          title: `Nova resposta em "${demand.title}"`,
          body,
          bodyIsHtml: true,
          href: `/portal/demandas/${demandId}`,
        },
      );
    }

    revalidateDemandThread(demandId, demand.companyId);
    return { success: true, id: created.id };
  } catch (error) {
    return actionError(error);
  }
}

/** Exclui mensagem: o próprio autor (equipe) ou super admin. */
export async function deleteDemandMessage(messageId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const [row] = await db
      .select({ message: demandMessages, companyId: demands.companyId })
      .from(demandMessages)
      .innerJoin(demands, eq(demandMessages.demandId, demands.id))
      .where(eq(demandMessages.id, messageId))
      .limit(1);
    if (!row) return { error: "Mensagem não encontrada." };
    await requireTeamCompanyAccess(user, row.companyId);
    if (user.role !== "super_admin" && row.message.authorId !== user.id) {
      return { error: "Só quem escreveu pode excluir." };
    }
    await db.delete(demandMessages).where(eq(demandMessages.id, messageId));
    revalidateDemandThread(row.message.demandId, row.companyId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─────────────────────────── Respostas prontas ───────────────────────────

export async function createReplyTemplate(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const data = replyTemplateSchema.parse(input);
    const body = sanitizeCommentHtml(data.body);
    if (isEmptyHtml(body)) return { error: "Escreva o texto." };
    const [row] = await db
      .insert(replyTemplates)
      .values({ title: data.title, body, createdBy: user.id })
      .returning({ id: replyTemplates.id });
    revalidatePath("/admin/configuracoes");
    return { success: true, id: row.id };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateReplyTemplate(id: string, input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = replyTemplateSchema.parse(input);
    const body = sanitizeCommentHtml(data.body);
    if (isEmptyHtml(body)) return { error: "Escreva o texto." };
    await db
      .update(replyTemplates)
      .set({ title: data.title, body, updatedAt: new Date() })
      .where(eq(replyTemplates.id, id));
    revalidatePath("/admin/configuracoes");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteReplyTemplate(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    await db.delete(replyTemplates).where(eq(replyTemplates.id, id));
    revalidatePath("/admin/configuracoes");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─────────────────────────── Base de conhecimento ───────────────────────────

function revalidateKb(slug?: string) {
  revalidatePath("/admin/conhecimento");
  revalidatePath("/portal/ajuda");
  if (slug) revalidatePath(`/portal/ajuda/${slug}`);
}

/** Slug único: acrescenta -2, -3… quando já existe. */
async function uniqueSlug(title: string, exceptId?: string): Promise<string> {
  const base = slugify(title);
  for (let i = 1; i < 100; i += 1) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const [taken] = await db
      .select({ id: kbArticles.id })
      .from(kbArticles)
      .where(
        exceptId
          ? and(eq(kbArticles.slug, candidate), ne(kbArticles.id, exceptId))
          : eq(kbArticles.slug, candidate),
      )
      .limit(1);
    if (!taken) return candidate;
  }
  return `${base}-${Date.now()}`;
}

export async function saveKbArticle(id: string | null, input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const data = kbArticleSchema.parse(input);
    const body = sanitizeArticleHtml(data.body);
    if (isEmptyHtml(body)) return { error: "Escreva o conteúdo." };
    const values = {
      title: data.title,
      category: data.category,
      summary: nullIfEmpty(data.summary),
      body,
      published: data.published,
      updatedAt: new Date(),
    };

    if (id) {
      const slug = await uniqueSlug(data.title, id);
      const [row] = await db
        .update(kbArticles)
        .set({ ...values, slug })
        .where(eq(kbArticles.id, id))
        .returning({ id: kbArticles.id, slug: kbArticles.slug });
      if (!row) return { error: "Artigo não encontrado." };
      revalidateKb(row.slug);
      return { success: true, id: row.id };
    }

    const slug = await uniqueSlug(data.title);
    const [row] = await db
      .insert(kbArticles)
      .values({ ...values, slug, createdBy: user.id })
      .returning({ id: kbArticles.id });
    revalidateKb(slug);
    return { success: true, id: row.id };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteKbArticle(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const [row] = await db
      .delete(kbArticles)
      .where(eq(kbArticles.id, id))
      .returning({ slug: kbArticles.slug });
    revalidateKb(row?.slug);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Voto "ajudou?" do leitor do portal. */
export async function voteKbArticle(id: string, helpful: boolean): Promise<ActionResult> {
  try {
    await requireUser();
    await db
      .update(kbArticles)
      .set(
        helpful
          ? { helpfulYes: sql`${kbArticles.helpfulYes} + 1` }
          : { helpfulNo: sql`${kbArticles.helpfulNo} + 1` },
      )
      .where(and(eq(kbArticles.id, id), eq(kbArticles.published, true)));
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

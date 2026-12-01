"use server";

import { requireTeamModule } from "@/lib/access/module-guard";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  ForbiddenError,
  requireSuperAdmin,
  requireTeamCompanyAccess,
  requireUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { bindEditorImages } from "@/lib/editor-images";
import { db, type DB } from "@/lib/db";
import { SUPPORT_CLOSE_KEY } from "@/lib/queries/demand-automation";
import { SQL_TODAY } from "@/lib/db/business-date";
import { appSettings, demandMessages, demands, kbArticles, kbReaders, replyTemplates } from "@/lib/db/schema";
import { clientUsersOfCompany, emailNotificationRecipients, queueNotifications, teamUsersOfCompany, type NotificationInput } from "@/lib/notifications";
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
      requireTeamModule(user, "demandas");
      await requireTeamCompanyAccess(user, demand.companyId);
    }
    const internal = !isClient && data.internal === true;

    const body = sanitizeCommentHtml(data.body);
    if (isEmptyHtml(body)) return { error: "Escreva a mensagem." };

    const saved = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(demands).where(eq(demands.id, demandId)).for("update");
      if (!current) return { error: "Demanda não encontrada." } as const;
      if (isClient && current.status === "encerrada") return { error: "Esta demanda foi encerrada. Abra uma nova demanda para continuar." } as const;
      const reopen = isClient && (current.status === "concluida" || current.status === "recusada");
      const [created] = await tx.insert(demandMessages)
        .values({ demandId, authorId: user.id, body, internal }).returning({ id: demandMessages.id });
      await bindEditorImages(tx, user.id, "messageId", created.id, body);
      const now = new Date();
      await tx.update(demands).set({
        updatedAt: now,
        ...(!isClient && !internal && !current.firstResponseAt && { firstResponseAt: now }),
        ...(reopen && { status: "em_analise" as const, resolvedAt: null, resolutionStartedAt: now, resolutionAlerted: false, satisfaction: null, closeWarningAt: null }),
      }).where(eq(demands.id, demandId));
      if (!internal) {
        await logActivity({ actorId: user.id, companyId: current.companyId, entityType: "demand", entityId: demandId,
          action: "demand.message_added", metadata: { title: current.title } }, tx);
      }
      const notification: NotificationInput = {
        type: "demand.message", body, bodyIsHtml: true,
        title: isClient ? `${user.name} respondeu "${current.title}"${reopen ? " (reaberta)" : ""}` : `Nova resposta em "${current.title}"`,
        href: `/${isClient ? "admin" : "portal"}/demandas/${demandId}`,
      };
      const recipients = internal ? [] : await (isClient ? teamUsersOfCompany : clientUsersOfCompany)(current.companyId, tx);
      const emails = await queueNotifications(tx, recipients.filter(id => id !== user.id), notification);
      return { id: created.id, emails, notification };
    });
    if ("error" in saved && saved.error) return { error: saved.error };
    if (!saved.id) return { error: "Não foi possível salvar a mensagem." };
    await emailNotificationRecipients(saved.emails, saved.notification);
    revalidateDemandThread(demandId, demand.companyId);
    return { success: true, id: saved.id };
  } catch (error) {
    return actionError(error);
  }
}

/** Exclui mensagem: o próprio autor (equipe) ou super admin. */
export async function deleteDemandMessage(messageId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "demandas");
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
    requireSuperAdmin(user);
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
async function uniqueSlug(connection: Pick<DB, "select" | "execute">, title: string): Promise<string> {
  const base = slugify(title);
  await connection.execute(sql`SELECT pg_advisory_xact_lock(hashtext('kb-slug'), hashtext(${base}))`);
  for (let i = 1; i < 100; i += 1) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const [taken] = await connection.select({ id: kbArticles.id }).from(kbArticles)
      .where(eq(kbArticles.slug, candidate)).limit(1);
    if (!taken) return candidate;
  }
  return `${base}-${Date.now()}`;
}

export async function saveKbArticle(id: string | null, input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "conhecimento");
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

    const row = await db.transaction(async (tx) => {
      const [saved] = id
        ? await tx.update(kbArticles).set(values).where(eq(kbArticles.id, id)).returning({ id: kbArticles.id, slug: kbArticles.slug })
        : await tx.insert(kbArticles).values({ ...values, slug: await uniqueSlug(tx, data.title), createdBy: user.id }).returning({ id: kbArticles.id, slug: kbArticles.slug });
      if (saved) await bindEditorImages(tx, user.id, "articleId", saved.id, body);
      return saved;
    });
    if (!row) return { error: "Artigo não encontrado." };
    revalidateKb(row.slug);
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

export async function recordKbRead(id: string, helpful: boolean | null): Promise<ActionResult> {
  try {
    const user = await requireUser();
    if (user.role !== "client") requireTeamModule(user, "conhecimento");
    if (user.role !== "client") throw new ForbiddenError();
    if (helpful !== null && typeof helpful !== "boolean") return { error: "Voto inválido." };
    return await db.transaction(async (tx) => {
      const [article] = await tx.select({ id: kbArticles.id }).from(kbArticles)
        .where(and(eq(kbArticles.id, id), eq(kbArticles.published, true))).for("update");
      if (!article) return { error: "Artigo indisponível." };
      const target = [kbReaders.articleId, kbReaders.userId];
      if (helpful === null) {
        const changed = await tx.insert(kbReaders).values({ articleId: id, userId: user.id, lastViewDay: SQL_TODAY })
          .onConflictDoUpdate({ target, set: { lastViewDay: SQL_TODAY }, setWhere: sql`${kbReaders.lastViewDay} IS DISTINCT FROM ${SQL_TODAY}` })
          .returning({ id: kbReaders.articleId });
        if (changed.length) await tx.update(kbArticles).set({ views: sql`${kbArticles.views} + 1` }).where(eq(kbArticles.id, id));
      } else {
        const changed = await tx.insert(kbReaders).values({ articleId: id, userId: user.id, helpful })
          .onConflictDoUpdate({ target, set: { helpful }, setWhere: isNull(kbReaders.helpful) })
          .returning({ id: kbReaders.articleId });
        if (!changed.length) return { error: "Sua avaliação já foi registrada." };
        await tx.update(kbArticles).set(helpful
          ? { helpfulYes: sql`${kbArticles.helpfulYes} + 1` }
          : { helpfulNo: sql`${kbArticles.helpfulNo} + 1` }).where(eq(kbArticles.id, id));
      }
      return { success: true };
    });
  } catch (error) {
    return actionError(error);
  }
}

export async function rateDemand(demandId: string, rating: number): Promise<ActionResult> {
  try {
    const user = await requireUser();
    if (user.role !== "client" || !user.companyId) throw new ForbiddenError();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Escolha uma nota de 1 a 5." };
    const changed = await db.update(demands).set({ satisfaction: rating }).where(and(
      eq(demands.id, demandId), eq(demands.companyId, user.companyId),
      sql`${demands.status} IN ('concluida', 'encerrada')`, isNull(demands.satisfaction)
    )).returning({ id: demands.id });
    if (!changed.length) return { error: "A avaliação já foi enviada ou a demanda não está concluída." };
    revalidateDemandThread(demandId, user.companyId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function saveAutoCloseDays(days: number): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    if (!Number.isInteger(days) || days < 0 || days > 90) return { error: "Escolha entre 0 e 90 dias." };
    await db.transaction(async (tx) => {
      const changed = await tx.insert(appSettings).values({ key: SUPPORT_CLOSE_KEY, value: days }).onConflictDoUpdate({
        target: appSettings.key, set: { value: days, updatedAt: new Date() },
        setWhere: sql`${appSettings.value} IS DISTINCT FROM to_jsonb(${days}::int)`,
      }).returning({ key: appSettings.key });
      if (changed.length) {
        await tx.update(demands).set({ closeWarningAt: null })
          .where(and(eq(demands.status, "concluida"), isNotNull(demands.closeWarningAt)));
      }
    });
    revalidatePath("/admin/configuracoes");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

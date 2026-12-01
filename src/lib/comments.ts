import { eq, inArray } from "drizzle-orm";

import { bindEditorImages } from "@/lib/editor-images";
import { extractMentionsFromHtml } from "@/lib/rich-text";
import { listMentionableTasks, listMentionableUsers } from "@/lib/queries/comments";
import { db } from "@/lib/db";
import { comments, users } from "@/lib/db/schema";
import { notifyUsers } from "@/lib/notifications";

export async function saveScopedComment(input: {
  projectId: string;
  companyId: string;
  taskId?: string;
  visibleToClient: boolean;
  authorId: string;
  parentId: string | null;
  body: string;
}) {
  const { mentions, taskMentions } = extractMentionsFromHtml(input.body);
  const [people, tasks] = await Promise.all([
    mentions.length ? listMentionableUsers(input.projectId, input.companyId, input.visibleToClient) : [],
    taskMentions.length ? listMentionableTasks(input.projectId, input.visibleToClient) : [],
  ]);
  const userIds = people.filter((person) => mentions.includes(person.id)).map((person) => person.id).slice(0, 10);
  const taskIds = tasks.filter((task) => taskMentions.includes(task.id)).map((task) => task.id).slice(0, 10);
  const [created] = await db.transaction(async (tx) => {
    const rows = await tx.insert(comments).values({
      taskId: input.taskId,
      projectId: input.taskId ? null : input.projectId,
      authorId: input.authorId,
      parentId: input.parentId,
      body: input.body,
      mentions: userIds.length ? userIds : null,
      taskMentions: taskIds.length ? taskIds : null,
    }).returning({ id: comments.id });
    await bindEditorImages(tx, input.authorId, "commentId", rows[0].id, input.body);
    return rows;
  });
  return { created, mentions: userIds };
}

/**
 * Resolve o comentário pai de uma resposta: valida que é da mesma tarefa ou
 * projeto e achata a thread para 1 nível (resposta a resposta pendura na raiz).
 */
export async function resolveCommentParent(
  scopeId: string,
  parentId: string | undefined | null,
  scope: "task" | "project" = "task",
): Promise<string | null> {
  if (!parentId) return null;
  const [parent] = await db
    .select({
      id: comments.id,
      taskId: comments.taskId,
      projectId: comments.projectId,
      parentId: comments.parentId,
    })
    .from(comments)
    .where(eq(comments.id, parentId))
    .limit(1);
  if (!parent) return null;
  const matchesScope =
    scope === "task"
      ? parent.taskId === scopeId
      : parent.projectId === scopeId;
  if (!matchesScope) return null;
  return parent.parentId ?? parent.id;
}

/** Autor do comentário pai (para notificar sobre a resposta). */
export async function getCommentAuthorId(
  commentId: string | null,
): Promise<string | null> {
  if (!commentId) return null;
  const [row] = await db
    .select({ authorId: comments.authorId })
    .from(comments)
    .where(eq(comments.id, commentId))
    .limit(1);
  return row?.authorId ?? null;
}

/**
 * Notifica os mencionados com @ (href por role: cliente → portal, equipe →
 * admin) e o autor do comentário respondido ("nova resposta").
 * Pode ser usado para comentários de tarefa ou de projeto.
 */
export async function notifyCommentMentions(input: {
  mentionIds: string[] | undefined;
  authorId: string;
  authorName: string;
  projectId: string;
  taskId?: string;
  taskTitle?: string;
  excerpt: string;
  /** HTML sanitizado do comentário para o corpo do e-mail. */
  bodyHtml?: string;
  parentAuthorId: string | null;
}): Promise<void> {
  const mentionIds = [
    ...new Set((input.mentionIds ?? []).filter((id) => id !== input.authorId)),
  ];
  const mentioned = mentionIds.length
    ? await db
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(inArray(users.id, mentionIds))
    : [];

  const clientIds = mentioned
    .filter((u) => u.role === "client")
    .map((u) => u.id);
  const teamIds = mentioned
    .filter((u) => u.role !== "client")
    .map((u) => u.id);

  const body = input.bodyHtml?.trim() || input.excerpt;
  const bodyIsHtml = Boolean(input.bodyHtml?.trim());

  const contextTitle = input.taskTitle ?? "Projeto";
  const taskHref = input.taskId
    ? `/portal/projetos/${input.projectId}/tarefas/${input.taskId}`
    : `/portal/projetos/${input.projectId}?tab=conversa`;
  const adminHref = input.taskId
    ? `/admin/tarefas/${input.taskId}`
    : `/admin/projetos/${input.projectId}?tab=conversa`;

  if (clientIds.length > 0) {
    await notifyUsers(clientIds, {
      type: "comment.mention",
      title: `${input.authorName} mencionou você em "${contextTitle}"`,
      body,
      bodyIsHtml,
      href: taskHref,
    });
  }
  if (teamIds.length > 0) {
    await notifyUsers(teamIds, {
      type: "comment.mention",
      title: `${input.authorName} mencionou você em "${contextTitle}"`,
      body,
      bodyIsHtml,
      href: adminHref,
    });
  }

  // Resposta a comentário: avisa o autor do pai (se já não foi mencionado)
  if (
    input.parentAuthorId &&
    input.parentAuthorId !== input.authorId &&
    !mentionIds.includes(input.parentAuthorId)
  ) {
    const [parentAuthor] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, input.parentAuthorId))
      .limit(1);
    if (parentAuthor) {
      const href =
        parentAuthor.role === "client" ? taskHref : adminHref;
      await notifyUsers([input.parentAuthorId], {
        type: "comment.reply",
        title: `${input.authorName} respondeu seu comentário em "${contextTitle}"`,
        body,
        bodyIsHtml,
        href,
      });
    }
  }
}

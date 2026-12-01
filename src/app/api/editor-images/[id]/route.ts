import { hasTeamModule } from "@/lib/access/team-modules";
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { getSessionUser, inColumn, visibleProjectScope, type SessionUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { comments, demandMessages, demands, editorImages, kbArticles, projects, tasks } from "@/lib/db/schema";
import { unattachedImage } from "@/lib/editor-images";

async function visibleImage(user: SessionUser) {
  const draft = and(unattachedImage, eq(editorImages.uploadedBy, user.id));
  if (user.role === "client") {
    if (!user.companyId) return draft;
    return or(
      draft,
      eq(kbArticles.published, true),
      and(eq(demands.companyId, user.companyId), eq(demandMessages.internal, false)),
      and(eq(projects.companyId, user.companyId), or(isNull(comments.taskId), eq(tasks.visibleToClient, true))),
    );
  }
  const scope = await visibleProjectScope(user);
  return or(
    draft,
    hasTeamModule(user, "conhecimento") ? isNotNull(kbArticles.id) : undefined,
    hasTeamModule(user, "demandas") ? (scope ? inColumn(demands.companyId, scope.companyIds) : isNotNull(demands.id)) : undefined,
    and(
      scope ? or(inColumn(projects.companyId, scope.companyIds), inColumn(projects.id, scope.projectIds)) : isNotNull(projects.id),
      or(sql`false`, hasTeamModule(user, "tarefas") ? isNotNull(comments.taskId) : undefined,
        hasTeamModule(user, "projetos") ? isNotNull(comments.projectId) : undefined),
    ),
  );
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });
  const [image] = await db.select({ bytes: editorImages.bytes, type: editorImages.contentType }).from(editorImages)
    .leftJoin(comments, eq(comments.id, editorImages.commentId))
    .leftJoin(tasks, eq(tasks.id, comments.taskId))
    .leftJoin(projects, eq(projects.id, sql`coalesce(${tasks.projectId}, ${comments.projectId})`))
    .leftJoin(demandMessages, eq(demandMessages.id, editorImages.messageId))
    .leftJoin(demands, eq(demands.id, demandMessages.demandId))
    .leftJoin(kbArticles, eq(kbArticles.id, editorImages.articleId))
    .where(and(eq(editorImages.id, id), await visibleImage(user)));
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.bytes), {
    headers: { "Content-Type": image.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

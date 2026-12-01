import "server-only";

import { and, eq, inArray, isNull, notInArray, or } from "drizzle-orm";
import sanitizeHtml from "sanitize-html";

import { ForbiddenError } from "@/lib/access/permissions";
import type { DB } from "@/lib/db";
import { editorImages } from "@/lib/db/schema";

type Transaction = Parameters<Parameters<DB["transaction"]>[0]>[0];
type ImageOwner = "commentId" | "messageId" | "articleId";

export const unattachedImage = and(isNull(editorImages.commentId), isNull(editorImages.messageId), isNull(editorImages.articleId));

/** Vincula o upload ao registro dentro da mesma transação que salva o HTML. */
export async function bindEditorImages(
  tx: Transaction,
  uploadedBy: string,
  owner: ImageOwner,
  ownerId: string,
  html: string,
) {
  const referenced = new Set<string>();
  if (html.includes("/api/editor-images/")) {
    sanitizeHtml(html, {
      transformTags: {
        img: (tagName, attribs) => {
          const match = /^\/api\/editor-images\/([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.exec(attribs.src ?? "");
          if (match) referenced.add(match[1].toLowerCase());
          return { tagName, attribs };
        },
      },
    });
  }
  const ids = [...referenced];
  if (ids.length) {
    const saved = await tx.update(editorImages).set({ [owner]: ownerId })
      .where(and(inArray(editorImages.id, ids), or(
        eq(editorImages[owner], ownerId),
        and(unattachedImage, eq(editorImages.uploadedBy, uploadedBy)),
      ))).returning({ id: editorImages.id });
    if (saved.length !== ids.length) throw new ForbiddenError("Uma imagem está indisponível. Insira o arquivo novamente.");
  }
  if (owner === "articleId") {
    await tx.delete(editorImages).where(and(
      eq(editorImages.articleId, ownerId),
      ids.length ? notInArray(editorImages.id, ids) : undefined,
    ));
  }
}

import { and, lt, sql } from "drizzle-orm";

import { getSessionUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { editorImages } from "@/lib/db/schema";
import { unattachedImage } from "@/lib/editor-images";
import { MAX_EDITOR_IMAGE_BYTES } from "@/lib/storage/constants";

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "image/png";
  if (bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))) return "image/jpeg";
  const header = bytes.toString("ascii", 0, 12);
  if (header.startsWith("GIF87a") || header.startsWith("GIF89a")) return "image/gif";
  if (header.startsWith("RIFF") && header.endsWith("WEBP")) return "image/webp";
  return null;
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  const declared = request.headers.get("content-type");
  if (!["image/png", "image/jpeg", "image/gif", "image/webp"].includes(declared ?? "")) {
    return Response.json({ error: "Selecione uma imagem PNG, JPEG, GIF ou WebP." }, { status: 415 });
  }
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_EDITOR_IMAGE_BYTES) {
      await reader.cancel();
      return Response.json({ error: "A imagem deve ter até 4 MB." }, { status: 413 });
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  const contentType = imageType(bytes);
  if (contentType !== declared || !contentType) {
    return Response.json({ error: "Formato de imagem inválido." }, { status: 415 });
  }
  const [image] = await db.transaction(async (tx) => {
    await tx.delete(editorImages).where(and(unattachedImage, lt(editorImages.createdAt, sql`now() - interval '7 days'`)));
    return tx.insert(editorImages).values({ uploadedBy: user.id, bytes, contentType }).returning({ id: editorImages.id });
  });
  return Response.json({ url: `/api/editor-images/${image.id}` }, { status: 201 });
}

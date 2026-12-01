import { MAX_EDITOR_IMAGE_BYTES } from "@/lib/storage/constants";

/** Envia a imagem privada que será vinculada ao comentário, mensagem ou artigo ao salvar. */
export async function uploadCommentImage(file: File): Promise<string> {
  if (file.size > MAX_EDITOR_IMAGE_BYTES) throw new Error("A imagem deve ter até 4 MB.");
  const response = await fetch("/api/editor-images", { method: "POST", body: file });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.url) throw new Error(payload?.error ?? "Falha ao enviar imagem.");
  return payload.url;
}

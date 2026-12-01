import { z } from "zod";

export const demandMessageSchema = z.object({
  body: z.string().trim().min(1, "Escreva a mensagem.").max(20000, "Mensagem muito longa."),
  internal: z.boolean().optional(),
});

export const replyTemplateSchema = z.object({
  title: z.string().trim().min(1, "Dê um nome à resposta.").max(120, "Máximo de 120 caracteres."),
  body: z.string().trim().min(1, "Escreva o texto.").max(20000, "Texto muito longo."),
});

export const kbArticleSchema = z.object({
  title: z.string().trim().min(1, "Informe o título.").max(200, "Máximo de 200 caracteres."),
  category: z.string().trim().min(1, "Informe a categoria.").max(80, "Máximo de 80 caracteres."),
  summary: z.string().trim().max(300, "Máximo de 300 caracteres.").optional().or(z.literal("")),
  body: z.string().trim().min(1, "Escreva o conteúdo.").max(200000, "Conteúdo muito longo."),
  published: z.boolean(),
});

export type KbArticleValues = z.infer<typeof kbArticleSchema>;

/** "Como emitir 2ª via?" → "como-emitir-2a-via". */
export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ª/g, "a")
    .replace(/º/g, "o")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200) || "artigo";
}

/** Troca {cliente}, {empresa} e {demanda} na resposta pronta. */
export function fillReplyTemplate(
  html: string,
  vars: { cliente: string; empresa: string; demanda: string },
): string {
  const escape = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return html
    .replace(/\{cliente\}/g, escape(vars.cliente))
    .replace(/\{empresa\}/g, escape(vars.empresa))
    .replace(/\{demanda\}/g, escape(vars.demanda));
}

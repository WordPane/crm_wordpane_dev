import { z } from "zod";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .optional()
    .or(z.literal(""));

/**
 * Lead enviado pelo site (API pública ou formulário pronto). Aceita os
 * nomes de campo mais comuns dos formulários (nome/name, telefone/phone…)
 * — a normalização acontece em `normalizeLeadPayload`.
 */
export const leadInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Informe seu nome.")
      .max(160, "Nome muito longo."),
    email: z.email("E-mail inválido.").max(255).optional().or(z.literal("")),
    phone: text(30),
    company: text(255),
    message: text(5000),
    service: text(160),
    utmSource: text(120),
    utmMedium: text(120),
    utmCampaign: text(160),
    utmTerm: text(160),
    utmContent: text(160),
    page: text(500),
    referrer: text(500),
  })
  .refine((v) => !!v.email || (v.phone?.replace(/\D/g, "").length ?? 0) >= 10, {
    message: "Informe um e-mail ou telefone para contato.",
    path: ["email"],
  });

export type LeadInput = z.infer<typeof leadInputSchema>;

/** Aliases aceitos por campo (pt-BR e en, snake/camel). */
const FIELD_ALIASES: Record<keyof LeadInput, string[]> = {
  name: ["name", "nome", "full_name", "fullName", "your-name"],
  email: ["email", "e-mail", "your-email"],
  phone: ["phone", "telefone", "whatsapp", "celular", "tel", "your-phone"],
  company: ["company", "empresa", "company_name", "organization"],
  message: ["message", "mensagem", "msg", "comments", "descricao", "your-message"],
  service: ["service", "servico", "serviço", "interesse", "plano", "subject", "assunto"],
  utmSource: ["utm_source", "utmSource"],
  utmMedium: ["utm_medium", "utmMedium"],
  utmCampaign: ["utm_campaign", "utmCampaign"],
  utmTerm: ["utm_term", "utmTerm"],
  utmContent: ["utm_content", "utmContent"],
  page: ["page", "page_url", "pageUrl", "url"],
  referrer: ["referrer", "referer"],
};

/** Campos-isca (honeypot): preenchidos só por robôs. */
export const HONEYPOT_FIELDS = ["website", "_gotcha", "hp_field"];

/** Converte um objeto de campos livres no formato do schema. */
export function normalizeLeadPayload(
  raw: Record<string, unknown>,
): Record<keyof LeadInput, string> {
  const out = {} as Record<keyof LeadInput, string>;
  for (const [field, aliases] of Object.entries(FIELD_ALIASES) as [
    keyof LeadInput,
    string[],
  ][]) {
    const key = aliases.find((a) => typeof raw[a] === "string" && raw[a]);
    out[field] = key ? String(raw[key]) : "";
  }
  return out;
}

export function isHoneypotFilled(raw: Record<string, unknown>): boolean {
  return HONEYPOT_FIELDS.some(
    (f) => typeof raw[f] === "string" && (raw[f] as string).trim() !== "",
  );
}

export const leadCaptureSettingsSchema = z.object({
  enabled: z.boolean(),
  stageId: z.uuid().optional().or(z.literal("")),
  ownerId: z.uuid().optional().or(z.literal("")),
  /** Uma origem por linha (https://meusite.com.br). */
  allowedOrigins: z.string().max(2000),
  formTitle: z.string().trim().min(1, "Informe o título.").max(120),
  formIntro: z.string().trim().max(300),
  successMessage: z.string().trim().min(1, "Informe a mensagem.").max(300),
  showServices: z.boolean(),
});

export type LeadCaptureSettingsValues = z.infer<typeof leadCaptureSettingsSchema>;

/** "https://site.com/x\nwww.outro.com" → ["https://site.com", "https://www.outro.com"] */
export function parseOrigins(value: string): string[] {
  const out = new Set<string>();
  for (const line of value.split(/[\n,]/)) {
    const v = line.trim();
    if (!v) continue;
    try {
      out.add(new URL(v.includes("://") ? v : `https://${v}`).origin);
    } catch {
      // ignora linha inválida
    }
  }
  return [...out];
}

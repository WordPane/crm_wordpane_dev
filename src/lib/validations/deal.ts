import { z } from "zod";

import type { Deal } from "@/lib/db/schema";
import { parseCurrencyToCents } from "@/lib/validations/quote";

export const dealSources = [
  "site",
  "indicacao",
  "whatsapp",
  "instagram",
  "google",
  "linkedin",
  "prospeccao",
  "evento",
  "cliente_atual",
  "outro",
] as const;

export const dealSourceLabels: Record<Deal["source"], string> = {
  site: "Site / formulário",
  indicacao: "Indicação",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  google: "Google",
  linkedin: "LinkedIn",
  prospeccao: "Prospecção ativa",
  evento: "Evento",
  cliente_atual: "Cliente atual",
  outro: "Outro",
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .optional()
    .or(z.literal(""));

const optionalUuid = z.uuid("Seleção inválida.").optional().or(z.literal(""));

export const dealFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Informe o que está sendo negociado.")
    .max(220, "Máximo de 220 caracteres."),
  contactName: z
    .string()
    .trim()
    .min(1, "Nome do contato é obrigatório.")
    .max(160, "Máximo de 160 caracteres."),
  contactEmail: z
    .email("E-mail inválido.")
    .max(255)
    .optional()
    .or(z.literal("")),
  contactPhone: optionalText(20),
  contactCompany: optionalText(255),
  contactPosition: optionalText(120),
  companyId: optionalUuid,
  stageId: z.uuid("Selecione a etapa."),
  source: z.enum(dealSources),
  value: z
    .string()
    .trim()
    .refine((v) => parseCurrencyToCents(v) !== null, "Valor inválido (ex.: 1.500,00)."),
  recurring: z.boolean(),
  serviceId: optionalUuid,
  ownerId: optionalUuid,
  expectedCloseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .optional()
    .or(z.literal("")),
  /** ISO 8601 (convertido do datetime-local no navegador). */
  nextContactAt: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Data inválida.")
    .optional()
    .or(z.literal("")),
  notes: optionalText(5000),
});

export type DealFormValues = z.infer<typeof dealFormSchema>;

export const emptyDealValues: DealFormValues = {
  title: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  contactCompany: "",
  contactPosition: "",
  companyId: "",
  stageId: "",
  source: "outro",
  value: "",
  recurring: false,
  serviceId: "",
  ownerId: "",
  expectedCloseDate: "",
  nextContactAt: "",
  notes: "",
};

export const dealLostSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Informe o motivo da perda.")
    .max(1000, "Máximo de 1000 caracteres."),
});

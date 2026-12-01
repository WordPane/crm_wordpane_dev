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
  /** Contato do cliente escolhido (preenche os campos de contato). */
  contactId: optionalUuid,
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
  contactId: "",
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

// ─────────────── Acompanhamento (contatos e reuniões) ───────────────

export const contactChannels = [
  "ligacao",
  "whatsapp",
  "email",
  "reuniao",
  "nota",
] as const;

export type ContactChannel = (typeof contactChannels)[number];

export const contactChannelLabels: Record<ContactChannel, string> = {
  ligacao: "Ligação",
  whatsapp: "WhatsApp",
  email: "E-mail",
  reuniao: "Reunião",
  nota: "Anotação",
};

const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Data inválida.");

export const dealContactSchema = z.object({
  channel: z.enum(contactChannels),
  text: z
    .string()
    .trim()
    .min(1, "Descreva o contato.")
    .max(2000, "Máximo de 2000 caracteres."),
  /** ISO = agenda o próximo retorno; "" = sem próximo; "keep" = mantém. */
  nextContactAt: isoDate.or(z.literal("")).or(z.literal("keep")),
});

export type DealContactValues = z.infer<typeof dealContactSchema>;

export const meetingStatuses = ["agendada", "realizada", "cancelada"] as const;

export const meetingStatusLabels: Record<
  (typeof meetingStatuses)[number],
  string
> = {
  agendada: "Agendada",
  realizada: "Realizada",
  cancelada: "Cancelada",
};

const meetingGuestEmail = z.string().trim().toLowerCase().max(255, "O e-mail excede 255 caracteres.")
  .pipe(z.email("E-mail de convidado inválido."));

export const meetingFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Informe o assunto da reunião.")
    .max(220, "Máximo de 220 caracteres."),
  dealId: optionalUuid,
  companyId: optionalUuid,
  /** ISO 8601 (convertido do datetime-local no navegador). */
  startsAt: isoDate,
  durationMinutes: z
    .number("Duração inválida.")
    .int()
    .min(15, "Mínimo de 15 minutos.")
    .max(480, "Máximo de 8 horas."),
  location: optionalText(500),
  notes: optionalText(5000),
  ownerId: optionalUuid,
  guestEmails: z.array(meetingGuestEmail).optional(),
  guestEmail: meetingGuestEmail.optional().or(z.literal("")),
  googleMeet: z.boolean().optional(),
  requestId: z.uuid().optional(),
  /** Envia os convites de calendário aos convidados. */
  sendInvite: z.boolean(),
});

export type MeetingFormValues = z.infer<typeof meetingFormSchema>;

export const meetingActionSchema = z.object({
  title: z.string().trim().min(1, "Informe o próximo passo.").max(220, "Use até 220 caracteres na ação."),
  dueDate: z.iso.date("Informe um prazo válido para a ação."),
  assigneeIds: z.array(z.uuid()).min(1, "Selecione pelo menos um responsável por ação.")
    .transform(ids => [...new Set(ids)]),
});

export type MeetingActionInput = z.infer<typeof meetingActionSchema>;

export const meetingOutcomeSchema = z.object({
  manualGoogleCancellation: z.boolean().optional(),
  actions: z.array(meetingActionSchema).optional(),
  status: z.enum(meetingStatuses),
  outcome: optionalText(5000),
});

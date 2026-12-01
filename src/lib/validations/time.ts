import { z } from "zod";

import { chargeBillingTypes } from "@/lib/validations/finance";

/**
 * Converte a duração digitada em minutos.
 * Aceita "1:30", "1h30", "1h", "45m", "45min", "1,5" (horas) e "90" (minutos
 * quando > 12, horas quando ≤ 12 — "2" vira 2 h). Null quando inválida.
 */
export function parseDuration(value: string): number | null {
  const v = value.trim().toLowerCase().replace(/\s+/g, "");
  if (!v) return null;
  let minutes: number | null = null;
  let m: RegExpMatchArray | null;
  if ((m = v.match(/^(\d{1,3}):(\d{1,2})$/))) {
    if (Number(m[2]) >= 60) return null;
    minutes = Number(m[1]) * 60 + Number(m[2]);
  } else if ((m = v.match(/^(\d{1,3})h(?:(\d{1,2})(?:m|min)?)?$/))) {
    if (Number(m[2] ?? 0) >= 60) return null;
    minutes = Number(m[1]) * 60 + Number(m[2] ?? 0);
  } else if ((m = v.match(/^(\d{1,4})(?:m|min)$/))) {
    minutes = Number(m[1]);
  } else if ((m = v.match(/^(\d{1,3})[.,](\d{1,2})$/))) {
    minutes = Math.round(Number(`${m[1]}.${m[2]}`) * 60);
  } else if ((m = v.match(/^(\d{1,4})$/))) {
    const n = Number(m[1]);
    minutes = n <= 12 ? n * 60 : n;
  }
  if (minutes === null || minutes <= 0 || minutes > 24 * 60) return null;
  return minutes;
}

/** 95 → "1h35"; 45 → "45min"; 120 → "2h". */
export function formatMinutes(total: number): string {
  if (total <= 0) return "0h";
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

/** Valor das horas: minutos × valor da hora (centavos), arredondado. */
export function minutesToValueCents(minutes: number, rateCents: number): number {
  return Math.round((minutes / 60) * rateCents);
}

const dateString = z.iso.date("Data inválida.");

/** Lançamento manual de horas. */
export const timeEntrySchema = z.object({
  projectId: z.uuid("Projeto inválido."),
  taskId: z.uuid().optional().or(z.literal("")),
  date: dateString,
  duration: z
    .string()
    .trim()
    .min(1, "Informe a duração.")
    .refine((v) => parseDuration(v) !== null, "Use 1:30, 1h30, 45min ou 1,5."),
  note: z.string().trim().max(500, "Máximo de 500 caracteres.").optional().or(z.literal("")),
  billable: z.boolean(),
});

export type TimeEntryValues = z.infer<typeof timeEntrySchema>;

/** Cobrança gerada a partir das horas selecionadas. */
export const chargeFromTimeSchema = z.object({
  fromFinance: z.boolean().optional(),
  projectId: z.uuid("Projeto inválido."),
  entryIds: z.array(z.uuid()).min(1, "Selecione as horas a cobrar."),
  rate: z.string().trim().min(1, "Informe o valor da hora."),
  description: z
    .string()
    .trim()
    .min(1, "Descreva a cobrança.")
    .max(500, "Máximo de 500 caracteres."),
  billingType: z.enum(chargeBillingTypes),
  dueDate: dateString,
});

export type ChargeFromTimeValues = z.infer<typeof chargeFromTimeSchema>;

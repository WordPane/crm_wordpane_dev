import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .optional()
    .or(z.literal(""));

export const contactFormSchema = z.object({
  companyId: z.uuid("Selecione o cliente."),
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome.")
    .max(160, "Máximo de 160 caracteres."),
  email: z.email("E-mail inválido.").max(255).optional().or(z.literal("")),
  phone: optionalText(20),
  position: optionalText(120),
  isPrimary: z.boolean(),
  notes: optionalText(2000),
});

export type ContactFormValues = z.infer<typeof contactFormSchema>;

export const emptyContactValues: ContactFormValues = {
  companyId: "",
  name: "",
  email: "",
  phone: "",
  position: "",
  isPrimary: false,
  notes: "",
};

export const tagFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome da etiqueta.")
    .max(40, "Máximo de 40 caracteres."),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida (use #RRGGBB)."),
});

export type TagFormValues = z.infer<typeof tagFormSchema>;

/** Cores sugeridas para novas etiquetas (legíveis nos dois temas). */
export const TAG_COLORS = [
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#dc2626",
  "#9333ea",
  "#db2777",
  "#0891b2",
  "#64748b",
] as const;

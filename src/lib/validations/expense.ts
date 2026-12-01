import { z } from "zod";

const optionalId = z.uuid("Selecione uma opção válida.").optional().or(z.literal(""));

export const expenseFormSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  description: z
    .string()
    .trim()
    .min(1, "Descreva a despesa.")
    .max(300, "Máximo de 300 caracteres."),
  amount: z.string().trim().min(1, "Informe o valor."),
  categoryId: optionalId,
  companyId: optionalId,
  projectId: optionalId,
  paid: z.boolean(),
  notes: z.string().trim().max(2000, "Máximo de 2000 caracteres.").optional().or(z.literal("")),
});

export type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

export const expenseCategorySchema = z.object({
  name: z.string().trim().min(1, "Informe o nome.").max(60, "Máximo de 60 caracteres."),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida."),
});

export const chargeReminderSettingsSchema = z.object({
  enabled: z.boolean(),
  beforeDays: z.number().int().min(0).max(30),
  onDueDate: z.boolean(),
  afterEveryDays: z.number().int().min(1).max(30),
  afterMax: z.number().int().min(0).max(30),
});

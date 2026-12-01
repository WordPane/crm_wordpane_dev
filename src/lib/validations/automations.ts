import { z } from "zod";

export const automationSettingsSchema = z.object({
  quoteDays: z.coerce.number().int().min(1, "O prazo deve ser de pelo menos um dia útil.").max(30),
  billingWeekday: z.coerce.number().int().min(0).max(6),
  maintenanceThreshold: z.coerce.number().int().min(0).max(100),
});

export type AutomationSettings = z.infer<typeof automationSettingsSchema>;

export const defaultAutomationSettings: AutomationSettings = {
  quoteDays: 2,
  billingWeekday: 5,
  maintenanceThreshold: 1,
};

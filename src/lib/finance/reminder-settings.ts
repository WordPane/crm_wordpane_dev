import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { appSettings } from "@/lib/db/schema";

export const CHARGE_REMINDERS_KEY = "finance.reminders";

export type ChargeReminderSettings = {
  enabled: boolean;
  /** Avisar N dias antes do vencimento (0 = não avisa). */
  beforeDays: number;
  /** Avisar no dia do vencimento. */
  onDueDate: boolean;
  /** Depois de vencida: repetir a cada N dias… */
  afterEveryDays: number;
  /** …até N lembretes (0 = não cobra depois do vencimento). */
  afterMax: number;
};

export const defaultChargeReminderSettings = (): ChargeReminderSettings => ({
  enabled: true,
  beforeDays: 3,
  onDueDate: true,
  afterEveryDays: 3,
  afterMax: 5,
});

export async function getChargeReminderSettings(): Promise<ChargeReminderSettings> {
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, CHARGE_REMINDERS_KEY))
    .limit(1);
  return row
    ? { ...defaultChargeReminderSettings(), ...(row.value as Partial<ChargeReminderSettings>) }
    : defaultChargeReminderSettings();
}

export async function saveChargeReminderSettings(
  value: ChargeReminderSettings,
): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key: CHARGE_REMINDERS_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: new Date() },
    });
}

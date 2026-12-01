import "server-only";

import { eq } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/lib/db";
import { appSettings } from "@/lib/db/schema";
import { automationSettingsSchema, defaultAutomationSettings } from "@/lib/validations/automations";

export const AUTOMATION_SETTINGS_KEY = "operations.automations";

export const getAutomationSettings = cache(async () => {
  const [setting] = await db.select({ value: appSettings.value }).from(appSettings)
    .where(eq(appSettings.key, AUTOMATION_SETTINGS_KEY));
  const parsed = automationSettingsSchema.safeParse(setting?.value);
  return parsed.success ? parsed.data : defaultAutomationSettings;
});

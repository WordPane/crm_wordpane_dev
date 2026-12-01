"use server";

import { revalidatePath } from "next/cache";

import { requireSuperAdmin, requireUser } from "@/lib/access/permissions";
import { AUTOMATION_SETTINGS_KEY } from "@/lib/automations/settings";
import { db } from "@/lib/db";
import { appSettings } from "@/lib/db/schema";
import { automationSettingsSchema } from "@/lib/validations/automations";
import { actionError, type ActionResult } from "@/server/actions/utils";

export async function saveAutomationSettings(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const value = automationSettingsSchema.parse(input);
    await db.insert(appSettings).values({ key: AUTOMATION_SETTINGS_KEY, value })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    for (const path of ["/admin/configuracoes", "/admin/agenda", "/admin/dashboard"]) revalidatePath(path);
    revalidatePath("/admin/orcamentos/[id]", "page");
    revalidatePath("/admin/clientes/[id]", "page");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

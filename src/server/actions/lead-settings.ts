"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { dealStages } from "@/lib/db/schema";
import { revalidatePath } from "next/cache";

import { requireSuperAdmin, requireUser } from "@/lib/access/permissions";
import {
  getLeadCaptureSettings,
  newLeadToken,
  saveLeadCaptureSettings,
} from "@/lib/leads/settings";
import {
  leadCaptureSettingsSchema,
  parseOrigins,
} from "@/lib/validations/lead";
import { actionError, type ActionResult } from "@/server/actions/utils";

export async function updateLeadCaptureSettings(
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = leadCaptureSettingsSchema.parse(input);
    if (data.stageId) {
      const [stage] = await db.select({ id: dealStages.id }).from(dealStages)
        .where(and(eq(dealStages.id, data.stageId), eq(dealStages.active, true), eq(dealStages.isFinal, false)));
      if (!stage) return { error: "Selecione uma etapa ativa e aberta para receber leads." };
    }
    const current = await getLeadCaptureSettings();
    await saveLeadCaptureSettings({
      ...current,
      enabled: data.enabled,
      stageId: data.stageId || null,
      ownerId: data.ownerId || null,
      allowedOrigins: parseOrigins(data.allowedOrigins),
      formTitle: data.formTitle,
      formIntro: data.formIntro,
      successMessage: data.successMessage,
      showServices: data.showServices,
    });
    revalidatePath("/admin/configuracoes");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Gera um novo token — o código antigo do site para de funcionar. */
export async function regenerateLeadToken(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const current = await getLeadCaptureSettings();
    await saveLeadCaptureSettings({ ...current, token: newLeadToken() });
    revalidatePath("/admin/configuracoes");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

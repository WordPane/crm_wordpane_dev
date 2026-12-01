"use server";

import { headers } from "next/headers";
import { ZodError } from "zod";

import { ingestLead } from "@/lib/leads/ingest";
import { allowLeadSubmission, clientIp } from "@/lib/leads/rate-limit";
import { getLeadCaptureSettings, tokenMatches } from "@/lib/leads/settings";
import {
  isHoneypotFilled,
  leadInputSchema,
  normalizeLeadPayload,
} from "@/lib/validations/lead";

export type PublicLeadResult =
  | { ok: true; message: string }
  | { ok: false; error: string; field?: string };

/** Envio do formulário pronto (/formulario/[token]) — público, sem login. */
export async function submitPublicLead(
  token: string,
  raw: Record<string, string>,
): Promise<PublicLeadResult> {
  const settings = await getLeadCaptureSettings();
  if (!settings.enabled || !tokenMatches(settings.token, token)) {
    return { ok: false, error: "Este formulário não está disponível." };
  }
  if (isHoneypotFilled(raw)) return { ok: true, message: settings.successMessage };

  const h = await headers();
  if (!allowLeadSubmission(clientIp(h))) {
    return {
      ok: false,
      error: "Muitos envios em sequência. Tente novamente em alguns minutos.",
    };
  }

  try {
    const input = leadInputSchema.parse(normalizeLeadPayload(raw));
    await ingestLead(input, settings, "formulario");
    return { ok: true, message: settings.successMessage };
  } catch (error) {
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      return {
        ok: false,
        error: issue?.message ?? "Confira os dados.",
        field: issue?.path[0] ? String(issue.path[0]) : undefined,
      };
    }
    console.error("Falha ao registrar lead (formulário):", error);
    return { ok: false, error: "Não foi possível enviar. Tente novamente." };
  }
}

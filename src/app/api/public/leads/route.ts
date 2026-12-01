import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { ingestLead } from "@/lib/leads/ingest";
import { allowLeadSubmission, clientIp } from "@/lib/leads/rate-limit";
import { getLeadCaptureSettings, tokenMatches } from "@/lib/leads/settings";
import {
  isHoneypotFilled,
  leadInputSchema,
  normalizeLeadPayload,
} from "@/lib/validations/lead";

/**
 * POST /api/public/leads — recebe leads do formulário do site.
 *
 * Autenticação: token público em `X-Lead-Token` ou no campo `token`.
 * Aceita JSON, form-urlencoded e multipart. Formulários HTML puros
 * podem enviar `redirect` (URL) para voltar ao site após o envio.
 */

function corsHeaders(origin: string | null, allowed: string[]): HeadersInit {
  const allowOrigin =
    allowed.length === 0 ? "*" : origin && allowed.includes(origin) ? origin : "";
  return {
    ...(allowOrigin ? { "Access-Control-Allow-Origin": allowOrigin } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Lead-Token",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export async function OPTIONS(request: Request) {
  const settings = await getLeadCaptureSettings();
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(request.headers.get("origin"), settings.allowedOrigins),
  });
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const json = await request.json().catch(() => null);
    return json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  }
  if (type.includes("form")) {
    const form = await request.formData();
    const out: Record<string, unknown> = {};
    for (const [key, value] of form.entries()) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  }
  return {};
}

/** Só aceita redirecionar para http(s) — evita javascript: e afins. */
function safeRedirect(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const settings = await getLeadCaptureSettings();
  const origin = request.headers.get("origin");
  const headers = corsHeaders(origin, settings.allowedOrigins);
  const reply = (status: number, body: Record<string, unknown>) =>
    NextResponse.json(body, { status, headers });

  if (!settings.enabled) {
    return reply(403, { ok: false, error: "Captura de leads desativada." });
  }
  if (settings.allowedOrigins.length > 0 && origin && !settings.allowedOrigins.includes(origin)) {
    return reply(403, { ok: false, error: "Origem não autorizada." });
  }

  const raw = await readBody(request);
  const token = request.headers.get("x-lead-token") ?? (raw.token as string | undefined);
  if (!tokenMatches(settings.token, token)) {
    return reply(401, { ok: false, error: "Token inválido." });
  }

  const redirectTo = safeRedirect(raw.redirect);

  // Robô: responde sucesso sem gravar nada
  if (isHoneypotFilled(raw)) {
    return redirectTo
      ? NextResponse.redirect(redirectTo, { status: 303, headers })
      : reply(200, { ok: true, message: settings.successMessage });
  }

  if (!allowLeadSubmission(clientIp(request.headers))) {
    return reply(429, {
      ok: false,
      error: "Muitos envios em sequência. Tente novamente em alguns minutos.",
    });
  }

  const payload = normalizeLeadPayload(raw);
  if (!payload.referrer) payload.referrer = request.headers.get("referer") ?? "";

  try {
    const input = leadInputSchema.parse(payload);
    await ingestLead(input, settings, "api");
  } catch (error) {
    if (error instanceof ZodError) {
      return reply(422, {
        ok: false,
        error: error.issues[0]?.message ?? "Dados inválidos.",
        field: error.issues[0]?.path[0],
      });
    }
    console.error("Falha ao registrar lead:", error);
    return reply(500, { ok: false, error: "Não foi possível enviar. Tente novamente." });
  }

  return redirectTo
    ? NextResponse.redirect(redirectTo, { status: 303, headers })
    : reply(200, { ok: true, message: settings.successMessage });
}

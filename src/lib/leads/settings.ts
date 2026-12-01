import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { appSettings } from "@/lib/db/schema";

/** Chave em app_settings da captura de leads do site. */
export const LEAD_CAPTURE_KEY = "leads.capture";

export type LeadCaptureSettings = {
  enabled: boolean;
  /** Token público que identifica o formulário (vai no HTML do site). */
  token: string;
  /** Etapa onde o lead entra (null = primeira etapa aberta). */
  stageId: string | null;
  /** Responsável padrão (null = sem responsável; avisa os super admins). */
  ownerId: string | null;
  /** Origens permitidas (CORS). Vazio = qualquer site. */
  allowedOrigins: string[];
  /** Textos do formulário pronto. */
  formTitle: string;
  formIntro: string;
  successMessage: string;
  /** Mostra o catálogo de serviços no formulário pronto. */
  showServices: boolean;
};

export const defaultLeadCaptureSettings = (): LeadCaptureSettings => ({
  enabled: false,
  token: newLeadToken(),
  stageId: null,
  ownerId: null,
  allowedOrigins: [],
  formTitle: "Fale com a gente",
  formIntro: "Conte o que você precisa e retornamos em até 1 dia útil.",
  successMessage: "Recebemos sua mensagem! Em breve entraremos em contato.",
  showServices: true,
});

/** Token URL-safe de 24 caracteres. */
export function newLeadToken(): string {
  return randomBytes(18).toString("base64url");
}

const CACHE_TTL_MS = 30_000;
let cache: { value: LeadCaptureSettings; expiresAt: number } | null = null;

export function invalidateLeadCaptureCache(): void {
  cache = null;
}

/** Configuração atual (padrão desativado quando nunca foi salva). */
export async function getLeadCaptureSettings(): Promise<LeadCaptureSettings> {
  if (cache && cache.expiresAt > Date.now()) return cache.value;
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, LEAD_CAPTURE_KEY))
    .limit(1);
  const value: LeadCaptureSettings = row
    ? { ...defaultLeadCaptureSettings(), ...(row.value as Partial<LeadCaptureSettings>) }
    : defaultLeadCaptureSettings();
  // Sem registro salvo o token é volátil — só passa a valer após salvar
  if (row) cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  return value;
}

export async function saveLeadCaptureSettings(
  value: LeadCaptureSettings,
): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key: LEAD_CAPTURE_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: new Date() },
    });
  invalidateLeadCaptureCache();
}

/** Comparação de token em tempo constante. */
export function tokenMatches(expected: string, received: string | null | undefined): boolean {
  if (!received || received.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return diff === 0;
}

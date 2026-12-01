import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";

import { hasTeamModule } from "@/lib/access/team-modules";
import { db, type DB } from "@/lib/db";
import { appSettings, googleCalendarAccounts, meetings, users } from "@/lib/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/email/crypto";

const KEY = "meetings.google_oauth";
export const googleCalendarScope = "https://www.googleapis.com/auth/calendar.events.owned";
export const googleStateCookie = "crm_google_calendar_state";
export class CalendarError extends Error {}

export function callbackUrl() {
  const base = process.env.AUTH_URL || process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL;
  return base ? new URL("/api/google-calendar/callback", base).toString() : null;
}

type Credentials = { clientId: string; clientSecret: string };
export async function googleCredentials(connection: Pick<DB, "select"> = db): Promise<Credentials | null> {
  const [row] = await connection.select().from(appSettings).where(eq(appSettings.key, KEY));
  if (!row) return null;
  const stored = row.value as Credentials;
  return { clientId: stored.clientId, clientSecret: decryptSecret(stored.clientSecret) };
}

export async function saveGoogleCredentials(clientId: string, secret: string) {
  if (!process.env.AUTH_SECRET) throw new CalendarError("Configure AUTH_SECRET para proteger as credenciais Google.");
  await db.transaction(async tx => {
    const [row] = await tx.select().from(appSettings).where(eq(appSettings.key, KEY)).for("update");
    const previous = row?.value as Credentials | undefined;
    if (previous && previous.clientId !== clientId) {
      const accounts = await tx.select({ id: googleCalendarAccounts.userId }).from(googleCalendarAccounts).limit(1);
      if (accounts.length) throw new CalendarError("Desconecte as contas da equipe antes de trocar o ID do aplicativo Google.");
    }
    const clientSecret = secret ? encryptSecret(secret) : previous?.clientSecret;
    if (!clientSecret || (!secret && previous?.clientId !== clientId)) throw new CalendarError("Informe o segredo do cliente OAuth.");
    const value = { clientId, clientSecret };
    await tx.insert(appSettings).values({ key: KEY, value }).onConflictDoUpdate({
      target: appSettings.key, set: { value, updatedAt: new Date() },
    });
  });
}

export async function linkedAccount(userId: string) {
  const [row] = await db.select({ email: googleCalendarAccounts.email, subject: googleCalendarAccounts.subject })
    .from(googleCalendarAccounts).where(eq(googleCalendarAccounts.userId, userId));
  return row ?? null;
}

export async function googleConnectionInfo(userId: string, admin: boolean) {
  const [[row], account] = await Promise.all([
    db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, KEY)),
    linkedAccount(userId),
  ]);
  const stored = row?.value as Credentials | undefined;
  return { configured: !!stored && !!callbackUrl(), email: account?.email ?? null,
    oauthClientId: admin ? stored?.clientId ?? "" : "", redirectUri: admin ? callbackUrl() : null };
}
export type GoogleConnectionInfo = Awaited<ReturnType<typeof googleConnectionInfo>>;

async function exchange(fields: Record<string, string>, connection: Pick<DB, "select"> = db) {
  const cred = await googleCredentials(connection);
  if (!cred) throw new CalendarError("Configure o aplicativo Google na Agenda.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(9000),
    body: new URLSearchParams({ client_id: cred.clientId, client_secret: cred.clientSecret, ...fields }),
  });
  if (!response.ok) throw new CalendarError("O Google não autorizou o acesso. Reconecte a conta do organizador na Agenda.");
  return await response.json() as { access_token: string; scope?: string; refresh_token?: string };
}

export async function acceptGoogleCode(userId: string, code: string, verifier: string) {
  const redirectUri = callbackUrl();
  if (!redirectUri) throw new CalendarError("Configure a URL pública do CRM.");
  const grant = await exchange({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri });
  if (!grant.scope?.split(" ").includes(googleCalendarScope) || !grant.refresh_token) {
    throw new CalendarError("Autorize o acesso aos eventos do seu calendário Google.");
  }
  const r = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: "Bearer " + grant.access_token }, cache: "no-store", signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw new CalendarError("Não foi possível confirmar a conta Google.");
  const identity = await r.json() as { sub?: string; email?: string; email_verified?: boolean };
  if (!identity.sub || !identity.email_verified || !identity.email) throw new CalendarError("A conta Google precisa de um e-mail verificado.");
  const { sub: subject, email } = identity;
  await db.transaction(async tx => {
    // A exclusão ou revogação de acesso pode ocorrer durante o consentimento no Google.
    const [organizer] = await tx.select({ role: users.role, allowedModules: users.allowedModules }).from(users)
      .where(and(eq(users.id, userId), eq(users.status, "active"), isNull(users.deletedAt))).for("update");
    if (!organizer || !hasTeamModule(organizer, "agenda")) throw new CalendarError("O organizador não tem mais acesso à Agenda.");
    const [conflict] = await tx.select({ id: meetings.id }).from(meetings).where(and(
      eq(meetings.googleOrganizerId, userId), eq(meetings.status, "agendada"), ne(meetings.googleAccountSub, subject),
    )).limit(1);
    if (conflict) throw new CalendarError("Reconecte a mesma conta Google que organizou suas reuniões agendadas.");
    const values = { subject, email, refreshToken: encryptSecret(grant.refresh_token!) };
    await tx.insert(googleCalendarAccounts).values({ userId, ...values }).onConflictDoUpdate({
      target: googleCalendarAccounts.userId, set: values,
    });
  });
}

export async function organizerAccessToken(userId: string | null, subject: string, connection: Pick<DB, "select">) {
  if (!userId) throw new CalendarError("A conta do organizador foi removida.");
  const [account] = await connection.select().from(googleCalendarAccounts).where(and(
    eq(googleCalendarAccounts.userId, userId), eq(googleCalendarAccounts.subject, subject),
  ));
  if (!account) throw new CalendarError("O organizador precisa reconectar a conta Google usada nesta reunião.");
  return (await exchange({ grant_type: "refresh_token", refresh_token: decryptSecret(account.refreshToken) }, connection)).access_token;
}

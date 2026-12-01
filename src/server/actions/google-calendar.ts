"use server";

import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { requireSuperAdmin, requireUser } from "@/lib/access/permissions";
import { requireTeamModule } from "@/lib/access/module-guard";
import { db } from "@/lib/db";
import { googleCalendarAccounts } from "@/lib/db/schema";
import { encryptSecret } from "@/lib/email/crypto";
import { CalendarError, callbackUrl, googleCalendarScope, googleCredentials, googleStateCookie, saveGoogleCredentials } from "@/lib/meetings/google-account";
import { actionError, type ActionResult } from "@/server/actions/utils";

export async function saveGoogleCalendarApp(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = z.object({
      clientId: z.string().trim().max(250).regex(/^[\w-]+\.apps\.googleusercontent\.com$/, "Informe o ID do cliente OAuth do Google."),
      clientSecret: z.string().trim().max(500),
    }).parse(input);
    await saveGoogleCredentials(data.clientId, data.clientSecret);
    revalidatePath("/admin/agenda");
    return { success: true };
  } catch (e) { return e instanceof CalendarError ? { error: e.message } : actionError(e); }
}

export async function startGoogleConnection(): Promise<{ url: string } | { error: string }> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    if (user.impersonatedBy) return { error: "Entre com sua própria conta para conectar o Google." };
    const credentials = await googleCredentials();
    const uri = callbackUrl();
    if (!credentials || !uri) return { error: "Peça ao administrador para configurar o aplicativo Google na Agenda." };
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    const expires = Date.now() + 10 * 60_000;
    (await cookies()).set(googleStateCookie, encryptSecret(JSON.stringify({ state, userId: user.id, verifier, expires })), {
      httpOnly: true, secure: uri.startsWith("https:"), sameSite: "lax", path: "/api/google-calendar/callback", maxAge: 600,
    });
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({ client_id: credentials.clientId, redirect_uri: uri, response_type: "code",
      scope: "openid email " + googleCalendarScope, state, prompt: "consent select_account", access_type: "offline",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    }).toString();
    return { url: url.toString() };
  } catch (e) { return actionError(e); }
}

export async function disconnectGoogleCalendar(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "agenda");
    if (user.impersonatedBy) return { error: "Entre com sua própria conta para desconectar o Google." };
    await db.delete(googleCalendarAccounts).where(eq(googleCalendarAccounts.userId, user.id));
    revalidatePath("/admin/agenda");
    return { success: true };
  } catch (e) { return actionError(e); }
}

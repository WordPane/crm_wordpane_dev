import { NextRequest, NextResponse } from "next/server";

import { getSessionUser } from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { decryptSecret } from "@/lib/email/crypto";
import { CalendarError, acceptGoogleCode, callbackUrl, googleStateCookie } from "@/lib/meetings/google-account";

export async function GET(request: NextRequest) {
  const uri = callbackUrl();
  if (!uri) return new NextResponse("URL pública do CRM não configurada.", { status: 503 });
  const user = await getSessionUser();
  const result = new URL("/admin/agenda", uri);
  try {
    const sealed = request.cookies.get(googleStateCookie)?.value;
    if (!user || user.impersonatedBy || !hasTeamModule(user, "agenda") || !sealed) {
      throw new CalendarError("Entre no CRM e inicie a conexão novamente pela Agenda.");
    }
    const { state, userId, verifier, expires } = JSON.parse(decryptSecret(sealed));
    const params = request.nextUrl.searchParams;
    if (userId !== user.id || expires < Date.now() || typeof state !== "string" || state !== params.get("state")) {
      throw new CalendarError("A autorização expirou. Conecte sua conta novamente.");
    }
    const code = params.get("code");
    if (!code || params.get("error")) throw new CalendarError("O Google não concedeu a autorização.");
    await acceptGoogleCode(user.id, code, verifier);
    result.searchParams.set("google", "conectado");
  } catch (error) {
    result.searchParams.set("googleErro", error instanceof CalendarError ? error.message : "Falha ao concluir a autorização. Tente novamente pela Agenda.");
  }
  const response = NextResponse.redirect(result);
  response.cookies.set(googleStateCookie, "", { path: "/api/google-calendar/callback", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

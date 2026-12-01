import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";

export default auth((req) => {
  const { nextUrl } = req;
  const session = req.auth;
  const path = nextUrl.pathname;
  const isLogin = path === "/login";
  const isCadastro = path === "/cadastro";
  const isPasswordReset =
    path === "/recuperar-senha" || path === "/redefinir-senha";
  const isPublic = isLogin || isCadastro || isPasswordReset;
  // Link público de orçamento: acessível com ou sem sessão
  const isPublicQuote = path.startsWith("/orcamento");
  // Formulário público de captura de leads (link ou iframe no site)
  const isPublicLeadForm = path.startsWith("/formulario/");
  // Assets do PWA podem ser acessados sem sessão
  const isPwaAsset =
    path === "/manifest.webmanifest" ||
    path === "/sw.js" ||
    path.startsWith("/api/brand/");

  if (isPublicQuote || isPublicLeadForm || isPwaAsset) return NextResponse.next();

  // Wizard de instalação: a página faz a própria guarda de estado/sessão
  if (path === "/setup") return NextResponse.next();

  if (!session?.user) {
    if (isPublic) return NextResponse.next();
    return NextResponse.redirect(new URL("/login", nextUrl));
  }

  const home =
    session.user.role === "client" ? "/portal/dashboard" : "/admin/dashboard";

  if (isPublic || path === "/") {
    return NextResponse.redirect(new URL(home, nextUrl));
  }

  // Cliente nunca acessa /admin; equipe nunca acessa /portal
  if (path.startsWith("/admin") && session.user.role === "client") {
    return NextResponse.redirect(new URL("/portal/dashboard", nextUrl));
  }
  if (path.startsWith("/portal") && session.user.role !== "client") {
    return NextResponse.redirect(new URL("/admin/dashboard", nextUrl));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|brand|favicon.ico).*)"],
};

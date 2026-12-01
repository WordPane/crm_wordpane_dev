"use server";

import { decode, encode } from "@auth/core/jwt";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { getSessionUser, requireSuperAdmin, requireUser } from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { IMPERSONATOR_COOKIE, SESSION_COOKIE_NAME, SESSION_MAX_AGE, sessionCookieOptions } from "@/lib/auth/session-cookie";
import { db } from "@/lib/db";
import { companies, users } from "@/lib/db/schema";

/**
 * Auto-login do super admin em um usuário cliente (impersonação):
 * grava um JWT de sessão daquele usuário e redireciona ao portal.
 * A sessão original fica em cookie de backup para ser restaurada ao sair.
 * O evento fica registrado na timeline da empresa.
 */
export async function impersonateUser(userId: string): Promise<never> {
  const admin = await requireUser();
  requireSuperAdmin(admin);

  const [target] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (
    !target ||
    target.role !== "client" ||
    target.status === "suspended" ||
    !target.companyId
  ) {
    redirect("/admin/clientes");
  }

  const jar = await cookies();

  // Guarda a sessão do super admin para restaurar ao sair da impersonação
  const currentToken = jar.get(SESSION_COOKIE_NAME)?.value;
  if (!currentToken) redirect("/login");
  jar.set(IMPERSONATOR_COOKIE, currentToken, {
    httpOnly: true, sameSite: "lax", path: "/", secure: true, maxAge: SESSION_MAX_AGE,
  });

  const token = await encode({
    token: {
      id: target.id,
      sub: target.id,
      name: target.name,
      email: target.email,
      role: target.role,
      companyId: target.companyId,
      impersonatedBy: admin.id,
      sessionVersion: target.sessionVersion,
      impersonatorSessionVersion: admin.sessionVersion ?? 0,
    },
    secret: process.env.AUTH_SECRET!,
    salt: SESSION_COOKIE_NAME,
    maxAge: SESSION_MAX_AGE,
  });

  jar.set(SESSION_COOKIE_NAME, token, { ...sessionCookieOptions, maxAge: SESSION_MAX_AGE });

  const [company] = await db
    .select({ nomeFantasia: companies.nomeFantasia, razaoSocial: companies.razaoSocial })
    .from(companies)
    .where(eq(companies.id, target.companyId))
    .limit(1);

  await logActivity({
    actorId: admin.id,
    companyId: target.companyId,
    entityType: "company",
    entityId: target.companyId,
    action: "auth.impersonated",
    metadata: {
      admin: admin.name,
      user: target.name,
      email: target.email,
      company: company?.nomeFantasia ?? company?.razaoSocial ?? "",
    },
  });

  redirect("/portal/dashboard");
}

/**
 * Encerra a impersonação: restaura a sessão original do super admin
 * e volta para o admin. Sem backup, vai para o login.
 */
export async function stopImpersonation(): Promise<never> {
  const jar = await cookies();
  const backup = jar.get(IMPERSONATOR_COOKIE)?.value;
  const active = await getSessionUser();
  jar.delete(IMPERSONATOR_COOKIE);

  if (backup && active?.impersonatedBy) {
    const original = await decode({
      token: backup, secret: process.env.AUTH_SECRET!, salt: SESSION_COOKIE_NAME,
    }).catch(() => null);
    if (original?.id === active.impersonatedBy) {
      jar.set(SESSION_COOKIE_NAME, backup, { ...sessionCookieOptions, maxAge: SESSION_MAX_AGE });
      redirect("/admin/dashboard");
    }
  }

  if (active?.impersonatedBy) {
    jar.set(SESSION_COOKIE_NAME, "", { ...sessionCookieOptions, maxAge: 0 });
  }
  redirect("/login");
}

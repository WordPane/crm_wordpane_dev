import { compare } from "bcryptjs";
import { eq, inArray } from "drizzle-orm";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

import { SESSION_COOKIE_NAME, SESSION_MAX_AGE, sessionCookieOptions } from "./session-cookie";
import "./types";

// Normaliza AUTH_URL/NEXTAUTH_URL para a origem, ignorando caminhos como
// /api/auth que possam ter sido salvos na Vercel/Dokploy.
function normalizeAuthUrlEnv(key: "AUTH_URL" | "NEXTAUTH_URL") {
  const raw = process.env[key];
  if (!raw) return;
  try {
    process.env[key] = new URL(raw).origin;
  } catch {
    // mantém valor original se não for uma URL válida
  }
}
normalizeAuthUrlEnv("AUTH_URL");
normalizeAuthUrlEnv("NEXTAUTH_URL");

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE }, // 7 dias
  pages: { signIn: "/login" },
  basePath: "/api/auth",
  trustHost: true,
  cookies: {
    sessionToken: {
      name: SESSION_COOKIE_NAME,
      options: sessionCookieOptions,
    },
    csrfToken: {
      name: "authjs.csrf-token",
      options: sessionCookieOptions,
    },
    callbackUrl: {
      name: "authjs.callback-url",
      options: sessionCookieOptions,
    },
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "E-mail", type: "email" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials) {
        const email = (credentials?.email as string | undefined)
          ?.trim()
          .toLowerCase();
        const password = credentials?.password as string | undefined;
        if (!email || !password) return null;

        const [user] = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (!user || user.deletedAt || user.status === "suspended") return null;

        const valid = await compare(password, user.passwordHash);
        if (!valid) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.avatarUrl,
          role: user.role,
          companyId: user.companyId,
          allowedModules: user.allowedModules,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.companyId = user.companyId;
        token.allowedModules = user.allowedModules;
        token.sessionVersion = user.sessionVersion;
        return token;
      }
      if (!token.id) return null;
      const ids = token.impersonatedBy ? [token.id, token.impersonatedBy] : [token.id];
      const accounts = await db.select({
        id: users.id, role: users.role, status: users.status, companyId: users.companyId,
        sessionVersion: users.sessionVersion, deletedAt: users.deletedAt, allowedModules: users.allowedModules,
        name: users.name, email: users.email, picture: users.avatarUrl,
      }).from(users).where(inArray(users.id, ids));
      const current = accounts.find(account => account.id === token.id);
      if (!current || current.deletedAt || current.status === "suspended" || current.sessionVersion !== (token.sessionVersion ?? 0)) return null;
      if (token.impersonatedBy) {
        const admin = accounts.find(account => account.id === token.impersonatedBy);
        if (!admin || admin.deletedAt || admin.sessionVersion !== (token.impersonatorSessionVersion ?? 0) || admin.role !== "super_admin" || admin.status === "suspended"
          || current.role !== "client" || !current.companyId) return null;
      }
      return { ...token, name: current.name, email: current.email, picture: current.picture,
        role: current.role, companyId: current.companyId, allowedModules: current.allowedModules, sessionVersion: current.sessionVersion };
    },
    session({ session, token }) {
      if (token) {
        session.user.id = token.id;
        session.user.role = token.role;
        session.user.companyId = token.companyId;
        session.user.allowedModules = token.allowedModules ?? null;
        session.user.sessionVersion = token.sessionVersion ?? 0;
        session.user.impersonatedBy = token.impersonatedBy ?? null;
      }
      return session;
    },
  },
});

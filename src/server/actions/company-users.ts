"use server";

import { requireTeamModule } from "@/lib/access/module-guard";
import { hashSync } from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/access/permissions";
import { assertPortfolioCompany, lockTeamPortfolio } from "@/lib/access/team-write";
import { db } from "@/lib/db";
import { companies, users } from "@/lib/db/schema";
import { sendWelcomeEmail } from "@/lib/notifications";
import {
  companyUserCreateSchema,
  companyUserUpdateSchema,
} from "@/lib/validations/user";
import {
  actionError,
  normalizeEmail,
  nullIfEmpty,
  type ActionResult,
} from "@/server/actions/utils";

export async function createCompanyUser(
  companyId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "clientes");
    const data = companyUserCreateSchema.parse(input);

    const company = await db.transaction(async (tx) => {
      const actor = await lockTeamPortfolio(tx, user, "clientes");
      assertPortfolioCompany(actor, companyId);
      const [company] = await tx.select({
        nomeFantasia: companies.nomeFantasia,
        razaoSocial: companies.razaoSocial,
      }).from(companies).where(eq(companies.id, companyId)).for("update");
      if (!company) throw new Error("Empresa não encontrada.");

      // Empresa sem admin: o novo usuário vira admin automaticamente
      // (cobre o primeiro usuário da empresa e empresas legadas sem admin).
      const [adminCount] = await tx
        .select({ value: sql<number>`count(*)::int` })
        .from(users)
        .where(
          and(
            eq(users.companyId, companyId),
            eq(users.role, "client"),
            eq(users.isCompanyAdmin, true),
          ),
        );
      const isCompanyAdmin =
        (adminCount?.value ?? 0) === 0 ? true : data.isCompanyAdmin;

      await tx.insert(users).values({
        name: data.name,
        email: normalizeEmail(data.email),
        phone: nullIfEmpty(data.phone),
        position: nullIfEmpty(data.position),
        passwordHash: hashSync(data.password, 10),
        role: "client",
        status: data.status,
        isCompanyAdmin,
        companyId,
      });
      return company;
    });

    // Envio após a confirmação do cadastro.
    await sendWelcomeEmail({
      to: normalizeEmail(data.email),
      name: data.name,
      companyName: company.nomeFantasia ?? company.razaoSocial,
      password: data.password,
    });

    revalidatePath(`/admin/clientes/${companyId}`);
    return { success: true };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe um usuário cadastrado com este e-mail.",
    });
  }
}

export async function updateCompanyUser(
  companyId: string,
  userId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "clientes");
    const data = companyUserUpdateSchema.parse(input);

    const password = data.password?.trim();
    const email = normalizeEmail(data.email);
    const updated = await db.transaction(async (tx) => {
      const actor = await lockTeamPortfolio(tx, user, "clientes");
      assertPortfolioCompany(actor, companyId);
      const [target] = await tx.update(users).set({
        name: data.name,
        email,
        phone: nullIfEmpty(data.phone),
        position: nullIfEmpty(data.position),
        status: data.status,
        isCompanyAdmin: data.isCompanyAdmin,
        ...(password ? { passwordHash: hashSync(password, 10) } : {}),
        sessionVersion: sql`case when ${Boolean(password)} or ${users.email} <> ${email}
          or ${users.status} <> ${data.status} then ${users.sessionVersion} + 1 else ${users.sessionVersion} end`,
        updatedAt: new Date(),
      }).where(and(eq(users.id, userId), eq(users.companyId, companyId), eq(users.role, "client")))
        .returning({ id: users.id });
      return target;
    });
    if (!updated) return { error: "Usuário não encontrado nesta empresa." };

    revalidatePath(`/admin/clientes/${companyId}`);
    return { success: true };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe um usuário cadastrado com este e-mail.",
    });
  }
}

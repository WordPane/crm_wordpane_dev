"use server";

import { eq } from "drizzle-orm";
import { hashSync } from "bcryptjs";

import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { invalidateSetupCache, superAdminLock } from "@/lib/setup";
import { bootstrapAdminSchema } from "@/lib/validations/user";
import {
  actionError,
  normalizeEmail,
  type ActionResult,
} from "@/server/actions/utils";

/**
 * Cria o primeiro super admin da instância (wizard /setup).
 * Ação pública, mas só funciona enquanto não existe nenhum super admin.
 */
export async function bootstrapSuperAdmin(
  input: unknown,
): Promise<ActionResult> {
  try {
    const data = bootstrapAdminSchema.parse(input);
    const created = await db.transaction(async (tx) => {
      await tx.execute(superAdminLock);
      const [existing] = await tx.select({ id: users.id }).from(users)
        .where(eq(users.role, "super_admin")).limit(1);
      if (existing) return false;
      await tx.insert(users).values({
        name: data.name,
        email: normalizeEmail(data.email),
        role: "super_admin",
        passwordHash: hashSync(data.password, 10),
        companyId: null,
      });
      return true;
    });
    if (!created) return { error: "A instância já possui um super administrador." };

    invalidateSetupCache();
    return { success: true };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe um usuário cadastrado com este e-mail.",
    });
  }
}

"use server";

import { hashSync } from "bcryptjs";
import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { requireSuperAdmin, requireUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { adminCompanyAssignments, users } from "@/lib/db/schema";
import { superAdminLock } from "@/lib/setup";
import { sendWelcomeEmail } from "@/lib/notifications";
import {
  adminAssignmentsSchema,
  teamMemberCreateSchema,
  teamMemberUpdateSchema,
} from "@/lib/validations/user";
import {
  actionError,
  normalizeEmail,
  nullIfEmpty,
  type ActionResult,
} from "@/server/actions/utils";

export async function createTeamMember(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = teamMemberCreateSchema.parse(input);

    await db.insert(users).values({
      name: data.name,
      email: normalizeEmail(data.email),
      position: nullIfEmpty(data.position),
      role: data.role,
      status: data.status,
      passwordHash: hashSync(data.password, 10),
      companyId: null,
    });

    // Boas-vindas com as credenciais (best-effort; depende de SMTP configurado)
    await sendWelcomeEmail({
      to: normalizeEmail(data.email),
      name: data.name,
      password: data.password,
    });

    revalidatePath("/admin/equipe");
    return { success: true };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe um usuário cadastrado com este e-mail.",
    });
  }
}

export async function updateTeamMember(
  memberId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = teamMemberUpdateSchema.parse(input);

    const error = await db.transaction(async (tx) => {
      await tx.execute(superAdminLock);
      const [actor] = await tx.select({ role: users.role, status: users.status })
        .from(users).where(eq(users.id, user.id));
      if (actor?.role !== "super_admin" || actor.status === "suspended") {
        return "Você não tem permissão para editar a equipe.";
      }

      const [member] = await tx.select({ role: users.role, status: users.status })
        .from(users).where(eq(users.id, memberId));
      if (!member || member.role === "client") return "Membro da equipe não encontrado.";

      if (member.role === "super_admin" && member.status === "active" &&
          (data.role !== "super_admin" || data.status !== "active")) {
        const [other] = await tx.select({ id: users.id }).from(users)
          .where(and(eq(users.role, "super_admin"), eq(users.status, "active"), ne(users.id, memberId)))
          .limit(1);
        if (!other) return "Mantenha pelo menos um super administrador ativo.";
      }

      const password = data.password?.trim();
      await tx.update(users).set({
        name: data.name,
        email: normalizeEmail(data.email),
        position: nullIfEmpty(data.position),
        role: data.role,
        status: data.status,
        ...(password ? { passwordHash: hashSync(password, 10) } : {}),
        updatedAt: new Date(),
      }).where(eq(users.id, memberId));
    });
    if (error) return { error };

    revalidatePath("/admin/equipe");
    return { success: true };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe um usuário cadastrado com este e-mail.",
    });
  }
}

export async function setAdminAssignments(
  adminId: string,
  companyIds: string[],
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const parsed = adminAssignmentsSchema.parse({ adminId, companyIds });

    const [member] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, parsed.adminId))
      .limit(1);
    if (!member || (member.role !== "admin" && member.role !== "super_admin")) {
      return { error: "Membro da equipe não encontrado." };
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(adminCompanyAssignments)
        .where(eq(adminCompanyAssignments.adminId, parsed.adminId));
      if (parsed.companyIds.length > 0) {
        await tx.insert(adminCompanyAssignments).values(
          parsed.companyIds.map((companyId) => ({
            adminId: parsed.adminId,
            companyId,
          })),
        );
      }
    });

    revalidatePath("/admin/equipe");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

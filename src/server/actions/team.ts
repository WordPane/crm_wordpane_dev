"use server";

import { randomUUID } from "node:crypto";
import { hashSync } from "bcryptjs";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { ForbiddenError, requireSuperAdmin, requireUser, type SessionUser } from "@/lib/access/permissions";
import { closeRunningTimer } from "@/lib/close-running-timer";
import { logActivity } from "@/lib/activities";
import { db, type DB } from "@/lib/db";
import {
  adminCompanyAssignments, adminCompanyExclusions, companies, googleCalendarAccounts,
  passwordResetTokens, projectMembers, serviceTeamMembers, users,
} from "@/lib/db/schema";
import { sendWelcomeEmail } from "@/lib/notifications";
import { superAdminLock } from "@/lib/setup";
import {
  adminAssignmentsSchema, teamMemberCreateSchema, teamMemberUpdateSchema, type TeamAccessValues,
} from "@/lib/validations/user";
import { actionError, normalizeEmail, nullIfEmpty, type ActionResult } from "@/server/actions/utils";

type TeamTx = Parameters<Parameters<DB["transaction"]>[0]>[0];

async function lockTeam(tx: TeamTx, actor: SessionUser) {
  await tx.execute(superAdminLock);
  const [current] = await tx.select({ id: users.id }).from(users).where(and(
    eq(users.id, actor.id), eq(users.role, "super_admin"), ne(users.status, "suspended"),
    isNull(users.deletedAt), eq(users.sessionVersion, actor.sessionVersion ?? 0),
  ));
  if (!current) throw new ForbiddenError();
}

async function findMember(tx: TeamTx, id: string) {
  const [member] = await tx.select({
    id: users.id, name: users.name, role: users.role, status: users.status,
    companyAccessMode: users.companyAccessMode, deletedAt: users.deletedAt, updatedAt: users.updatedAt,
  }).from(users).where(and(eq(users.id, id), inArray(users.role, ["super_admin", "admin"]))).for("update");
  return member;
}

async function hasOtherActiveSuperAdmin(tx: TeamTx, memberId: string) {
  const [other] = await tx.select({ id: users.id }).from(users).where(and(
    eq(users.role, "super_admin"), eq(users.status, "active"), isNull(users.deletedAt), ne(users.id, memberId),
  )).limit(1);
  return Boolean(other);
}

/** A lista é de exceções em "all" e de concessões nos demais modos. */
async function replaceCompanyLinks(tx: TeamTx, memberId: string, access: Pick<TeamAccessValues, "companyMode" | "companyIds">) {
  const ids = [...new Set(access.companyIds)];
  if (ids.length) {
    const found = await tx.select({ id: companies.id }).from(companies).where(inArray(companies.id, ids));
    if (found.length !== ids.length) throw new ForbiddenError("Um dos clientes selecionados deixou de existir. Atualize a página.");
  }
  await tx.delete(adminCompanyAssignments).where(eq(adminCompanyAssignments.adminId, memberId));
  await tx.delete(adminCompanyExclusions).where(eq(adminCompanyExclusions.adminId, memberId));
  if (ids.length) {
    const links = ids.map(companyId => ({ adminId: memberId, companyId }));
    if (access.companyMode === "all") await tx.insert(adminCompanyExclusions).values(links);
    else await tx.insert(adminCompanyAssignments).values(links);
  }
}

const newAccess: TeamAccessValues = { companyMode: "selected", companyIds: [], allowedModules: null };

export async function createTeamMember(input: unknown): Promise<ActionResult> {
  try {
    const actor = await requireUser();
    requireSuperAdmin(actor);
    const data = teamMemberCreateSchema.parse(input);
    const access = data.role === "super_admin" ? newAccess : data.access ?? newAccess;
    if (access.companyMode === "legacy") return { error: "Escolha o acesso a clientes do novo membro." };
    const email = normalizeEmail(data.email);
    const passwordHash = hashSync(data.password, 10);
    const id = await db.transaction(async tx => {
      await lockTeam(tx, actor);
      const [created] = await tx.insert(users).values({
        name: data.name, email, passwordHash, position: nullIfEmpty(data.position),
        role: data.role, status: data.status, companyId: null,
        companyAccessMode: access.companyMode, allowedModules: access.allowedModules,
      }).returning({ id: users.id });
      await replaceCompanyLinks(tx, created.id, access);
      await logActivity({ actorId: actor.id, entityType: "member", entityId: created.id, action: "team.created" }, tx);
      return created.id;
    });
    await sendWelcomeEmail({ to: email, name: data.name, password: data.password });
    revalidatePath("/admin/equipe");
    return { success: true, id };
  } catch (error) {
    return actionError(error, { uniqueMessage: "Já existe um usuário cadastrado com este e-mail." });
  }
}

export async function updateTeamMember(memberId: string, input: unknown): Promise<ActionResult> {
  try {
    const actor = await requireUser();
    requireSuperAdmin(actor);
    const data = teamMemberUpdateSchema.parse(input);
    const passwordHash = data.password ? hashSync(data.password, 10) : undefined;
    const error = await db.transaction(async tx => {
      await lockTeam(tx, actor);
      const member = await findMember(tx, memberId);
      if (!member || member.deletedAt) return "Membro da equipe não encontrado.";
      if (data.expectedUpdatedAt && data.expectedUpdatedAt !== member.updatedAt.toISOString()) {
        return "Este cadastro foi atualizado. Recarregue a página para revisar as permissões atuais.";
      }
      const reducingAdmin = data.role !== "super_admin" || data.status !== "active";
      if (member.role === "super_admin" && member.status === "active" && reducingAdmin && !await hasOtherActiveSuperAdmin(tx, memberId)) {
        return "Mantenha pelo menos um super administrador ativo.";
      }
      if (member.id === actor.id && (data.role !== member.role || data.status !== member.status)) {
        return "Outro super administrador deve alterar o perfil ou o status da sua conta.";
      }
      const access = data.role === "super_admin" || (member.role === "super_admin" && !data.access)
        ? newAccess : data.access;
      if (access?.companyMode === "legacy" && (member.role !== "admin" || member.companyAccessMode !== "legacy")) {
        return "Escolha quais clientes este membro poderá acessar.";
      }
      const revokeSessions = Boolean(passwordHash || member.role !== data.role || (data.status === "suspended" && member.status !== "suspended"));
      await tx.update(users).set({
        name: data.name, email: normalizeEmail(data.email), position: nullIfEmpty(data.position),
        role: data.role, status: data.status, passwordHash,
        companyAccessMode: access?.companyMode, allowedModules: access?.allowedModules,
        sessionVersion: revokeSessions ? sql`${users.sessionVersion} + 1` : undefined,
        updatedAt: new Date(),
      }).where(eq(users.id, memberId));
      if (data.status === "suspended") await closeRunningTimer(memberId, tx);
      if (access) await replaceCompanyLinks(tx, memberId, access);
      if (revokeSessions) await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, memberId));
      await logActivity({ actorId: actor.id, entityType: "member", entityId: memberId, action: "team.updated",
        metadata: { role: data.role, status: data.status, companyAccessMode: access?.companyMode } }, tx);
    });
    if (error) return { error };
    revalidatePath("/admin/equipe");
    return { success: true };
  } catch (error) {
    return actionError(error, { uniqueMessage: "Já existe um usuário cadastrado com este e-mail." });
  }
}

export async function deleteTeamMember(memberId: string): Promise<ActionResult> {
  try {
    const actor = await requireUser();
    requireSuperAdmin(actor);
    if (actor.id === memberId) return { error: "Você precisa de outro super administrador para excluir sua conta." };
    const error = await db.transaction(async tx => {
      await lockTeam(tx, actor);
      const member = await findMember(tx, memberId);
      if (!member) return "Membro da equipe não encontrado.";
      if (member.deletedAt) return;
      if (member.role === "super_admin" && member.status === "active" && !await hasOtherActiveSuperAdmin(tx, memberId)) {
        return "Mantenha pelo menos um super administrador ativo.";
      }
      // Mantém a autoria de comentários, arquivos, horas e demais registros históricos.
      const now = new Date();
      await tx.update(users).set({
        deletedAt: now, updatedAt: now, status: "suspended", email: `excluido-${randomUUID()}@conta.invalid`,
        passwordHash: "!", phone: null, avatarUrl: null, position: null, notifyPopup: false,
        allowedModules: [], companyAccessMode: "selected", sessionVersion: sql`${users.sessionVersion} + 1`,
      }).where(eq(users.id, memberId));
      await closeRunningTimer(memberId, tx);
      await replaceCompanyLinks(tx, memberId, newAccess);
      await tx.delete(projectMembers).where(eq(projectMembers.userId, memberId));
      await tx.delete(serviceTeamMembers).where(eq(serviceTeamMembers.userId, memberId));
      await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, memberId));
      await tx.delete(googleCalendarAccounts).where(eq(googleCalendarAccounts.userId, memberId));
      await logActivity({ actorId: actor.id, entityType: "member", entityId: memberId, action: "team.deleted" }, tx);
    });
    if (error) return { error };
    revalidatePath("/admin/equipe");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

// Compatibilidade com o diálogo de atribuições da versão anterior.
export async function setAdminAssignments(adminId: string, companyIds: string[]): Promise<ActionResult> {
  try {
    const actor = await requireUser();
    requireSuperAdmin(actor);
    const parsed = adminAssignmentsSchema.parse({ adminId, companyIds });
    const error = await db.transaction(async tx => {
      await lockTeam(tx, actor);
      const member = await findMember(tx, parsed.adminId);
      if (!member || member.deletedAt || member.role !== "admin") return "Membro da equipe não encontrado.";
      if (member.companyAccessMode === "all") return "Edite as exceções de clientes no cadastro do membro.";
      await replaceCompanyLinks(tx, member.id, { companyMode: member.companyAccessMode, companyIds: parsed.companyIds });
      await tx.update(users).set({ updatedAt: new Date() }).where(eq(users.id, member.id));
    });
    if (error) return { error };
    revalidatePath("/admin/equipe");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

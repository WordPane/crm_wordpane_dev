import { and, asc, inArray, isNull, or, eq } from "drizzle-orm";

import {
  requireSuperAdmin,
  requireTeam,
  type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import {
  adminCompanyExclusions,
  adminCompanyAssignments,
  companies,
  users,
  type User,
} from "@/lib/db/schema";

export type TeamUserItem = {
  id: string;
  name: string;
  email: string;
  position: string | null;
  role: "super_admin" | "admin";
  status: User["status"];
  companyAccessMode: User["companyAccessMode"];
  allowedModules: User["allowedModules"];
  companyIds: string[];
  updatedAt: Date;
};

export type CompanySelectItem = {
  id: string;
  name: string;
};

/** Usuários da equipe interna (super_admin/admin) com nº de empresas atribuídas. */
export async function listTeamUsers(user: SessionUser): Promise<TeamUserItem[]> {
  requireSuperAdmin(user);

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      position: users.position,
      role: users.role,
      status: users.status,
      companyAccessMode: users.companyAccessMode,
      allowedModules: users.allowedModules,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .where(and(isNull(users.deletedAt), inArray(users.role, ["super_admin", "admin"])))
    .orderBy(asc(users.name));

  if (rows.length === 0) return [];

  const memberIds = rows.map((r) => r.id);
  const [assignments, exclusions] = await Promise.all(
    [adminCompanyAssignments, adminCompanyExclusions].map(table =>
      db.select({ adminId: table.adminId, companyId: table.companyId })
        .from(table).where(inArray(table.adminId, memberIds)),
    ),
  );

  function byMember(links: typeof assignments) {
    const grouped = new Map<string, string[]>();
    for (const { adminId, companyId } of links) {
      const ids = grouped.get(adminId) ?? [];
      ids.push(companyId);
      grouped.set(adminId, ids);
    }
    return grouped;
  }
  const granted = byMember(assignments);
  const excluded = byMember(exclusions);

  return rows.map((r) => ({
    ...r,
    role: r.role as TeamUserItem["role"],
    companyIds: (r.companyAccessMode === "all" ? excluded : granted).get(r.id) ?? [],
  }));
}

/** Todas as empresas, para seleção (diálogo de atribuições — uso restrito a super_admin). */
export async function listAllCompaniesForSelect(user: SessionUser): Promise<CompanySelectItem[]> {
  requireSuperAdmin(user);
  const rows = await db
    .select({
      id: companies.id,
      razaoSocial: companies.razaoSocial,
      nomeFantasia: companies.nomeFantasia,
    })
    .from(companies)
    .orderBy(asc(companies.razaoSocial));

  return rows.map((r) => ({ id: r.id, name: r.nomeFantasia || r.razaoSocial }));
}

/** Membros ativos da equipe, para selects de responsável (qualquer membro da equipe). */
export async function listTeamSelectOptions(
  user: SessionUser,
): Promise<CompanySelectItem[]> {
  requireTeam(user);
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      and(
        or(eq(users.role, "super_admin"), eq(users.role, "admin")),
        eq(users.status, "active"),
      ),
    )
    .orderBy(asc(users.name));
}

import { hasTeamModule } from "@/lib/access/team-modules";
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";

import {
  requireTeam,
  requireTeamCompanyAccess,
  visibleCompanyIds,
  type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { companies, contacts, deals } from "@/lib/db/schema";

export type ContactItem = {
  id: string;
  companyId: string;
  companyName: string;
  name: string;
  email: string | null;
  phone: string | null;
  position: string | null;
  isPrimary: boolean;
  notes: string | null;
  /** Oportunidades vinculadas a este contato. */
  dealCount: number | null;
  createdAt: Date;
};

const companyName = sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`;

const contactColumns = (user: SessionUser) => ({
  id: contacts.id,
  companyId: contacts.companyId,
  companyName,
  name: contacts.name,
  email: contacts.email,
  phone: contacts.phone,
  position: contacts.position,
  isPrimary: contacts.isPrimary,
  notes: contacts.notes,
  dealCount: hasTeamModule(user, "vendas")
    ? sql<number>`(select count(*)::int from ${deals}
        where ${deals.contactId} = ${contacts.id} and ${deals.companyId} = ${contacts.companyId})`
    : sql<null>`null`,
  createdAt: contacts.createdAt,
});

/** Todos os contatos das empresas visíveis, com busca opcional. */
export async function listContacts(
  user: SessionUser,
  search?: string,
): Promise<ContactItem[]> {
  requireTeam(user);
  const scope = await visibleCompanyIds(user);
  if (scope && scope.length === 0) return [];

  const conditions: SQL[] = [];
  if (scope) conditions.push(inArray(contacts.companyId, scope));
  const q = search?.trim();
  if (q) {
    const like = `%${q}%`;
    conditions.push(
      or(
        ilike(contacts.name, like),
        ilike(contacts.email, like),
        ilike(contacts.phone, like),
        ilike(contacts.position, like),
        ilike(companies.razaoSocial, like),
        ilike(companies.nomeFantasia, like),
      )!,
    );
  }

  return db
    .select(contactColumns(user))
    .from(contacts)
    .innerJoin(companies, eq(contacts.companyId, companies.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(contacts.name))
    .limit(500);
}

/** Contatos de um cliente — o principal primeiro. */
export async function listCompanyContacts(
  user: SessionUser,
  companyId: string,
): Promise<ContactItem[]> {
  await requireTeamCompanyAccess(user, companyId);
  return db
    .select(contactColumns(user))
    .from(contacts)
    .innerJoin(companies, eq(contacts.companyId, companies.id))
    .where(eq(contacts.companyId, companyId))
    .orderBy(desc(contacts.isPrimary), asc(contacts.name));
}

export type ContactOption = {
  id: string;
  companyId: string;
  name: string;
  email: string | null;
  phone: string | null;
  position: string | null;
};

/** Contatos para escolher no formulário da oportunidade. */
export async function listContactOptions(
  user: SessionUser,
): Promise<ContactOption[]> {
  requireTeam(user);
  const scope = await visibleCompanyIds(user);
  if (scope && scope.length === 0) return [];
  return db
    .select({
      id: contacts.id,
      companyId: contacts.companyId,
      name: contacts.name,
      email: contacts.email,
      phone: contacts.phone,
      position: contacts.position,
    })
    .from(contacts)
    .where(scope ? inArray(contacts.companyId, scope) : undefined)
    .orderBy(desc(contacts.isPrimary), asc(contacts.name));
}

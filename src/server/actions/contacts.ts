"use server";

import { assertPortfolioCompany, lockTeamPortfolio } from "@/lib/access/team-write";
import { requireTeamModule } from "@/lib/access/module-guard";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  ForbiddenError,
  requireUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { db, type DB } from "@/lib/db";
import { companies, contacts, deals } from "@/lib/db/schema";
import { contactFormSchema } from "@/lib/validations/contact";
import {
  actionError,
  normalizeEmail,
  nullIfEmpty,
  type ActionResult,
} from "@/server/actions/utils";

function revalidateContacts(companyId: string) {
  revalidatePath("/admin/contatos");
  revalidatePath(`/admin/clientes/${companyId}`);
  revalidatePath("/admin/vendas");
}

async function getContactCompany(id: string): Promise<string> {
  const [row] = await db
    .select({ companyId: contacts.companyId })
    .from(contacts)
    .where(eq(contacts.id, id))
    .limit(1);
  if (!row) throw new ForbiddenError("Contato não encontrado.");
  return row.companyId;
}

/** Garante um único contato principal por empresa. */
async function clearOtherPrimary(tx: Pick<DB, "update">, companyId: string, keepId: string) {
  await tx
    .update(contacts)
    .set({ isPrimary: false })
    .where(
      and(
        eq(contacts.companyId, companyId),
        eq(contacts.isPrimary, true),
        ne(contacts.id, keepId),
      ),
    );
}

export async function createContact(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "contatos");
    const data = contactFormSchema.parse(input);
    const created = await db.transaction(async (tx) => {
      const actor = await lockTeamPortfolio(tx, user, "contatos");
      assertPortfolioCompany(actor, data.companyId);
      await tx.select({ id: companies.id }).from(companies)
        .where(eq(companies.id, data.companyId)).for("update");
      // O primeiro contato da empresa vira o principal
      const [existing] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(eq(contacts.companyId, data.companyId))
        .limit(1);

      const [created] = await tx
        .insert(contacts)
        .values({
          companyId: data.companyId,
          name: data.name,
          email: data.email ? normalizeEmail(data.email) : null,
          phone: nullIfEmpty(data.phone),
          position: nullIfEmpty(data.position),
          notes: nullIfEmpty(data.notes),
          isPrimary: data.isPrimary || !existing,
        })
        .returning({ id: contacts.id, isPrimary: contacts.isPrimary });

      if (created.isPrimary) await clearOtherPrimary(tx, data.companyId, created.id);
      return created;
    });

    await logActivity({
      actorId: user.id,
      companyId: data.companyId,
      entityType: "company",
      entityId: data.companyId,
      action: "contact.created",
      metadata: { name: data.name },
    });

    revalidateContacts(data.companyId);
    return { success: true, id: created.id };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateContact(
  id: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "contatos");
    const currentCompanyId = await getContactCompany(id);
    const data = contactFormSchema.parse(input);
    await db.transaction(async (tx) => {
      const actor = await lockTeamPortfolio(tx, user, "contatos");
      assertPortfolioCompany(actor, currentCompanyId);
      assertPortfolioCompany(actor, data.companyId);
      await tx.select({ id: companies.id }).from(companies)
        .where(inArray(companies.id, [currentCompanyId, data.companyId]))
        .orderBy(asc(companies.id)).for("update");
      const [updated] = await tx
        .update(contacts)
        .set({
          companyId: data.companyId,
          name: data.name,
          email: data.email ? normalizeEmail(data.email) : null,
          phone: nullIfEmpty(data.phone),
          position: nullIfEmpty(data.position),
          notes: nullIfEmpty(data.notes),
          isPrimary: data.isPrimary,
          updatedAt: new Date(),
        })
        .where(and(eq(contacts.id, id), eq(contacts.companyId, currentCompanyId)))
        .returning({ id: contacts.id });
      if (!updated) throw new ForbiddenError("O contato foi alterado. Atualize a página.");

      if (data.isPrimary) await clearOtherPrimary(tx, data.companyId, id);
      if (data.companyId !== currentCompanyId) {
        // A oportunidade retém o contato histórico copiado da empresa anterior.
        await tx.update(deals).set({ contactId: null })
          .where(and(eq(deals.contactId, id), eq(deals.companyId, currentCompanyId)));
      }
    });

    revalidateContacts(data.companyId);
    if (data.companyId !== currentCompanyId) revalidateContacts(currentCompanyId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteContact(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "contatos");
    const companyId = await getContactCompany(id);

    // Oportunidades vinculadas mantêm nome/telefone/e-mail copiados
    await db.transaction(async tx => {
      const actor = await lockTeamPortfolio(tx, user, "contatos");
      assertPortfolioCompany(actor, companyId);
      await tx.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.companyId, companyId)));
    });
    revalidateContacts(companyId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

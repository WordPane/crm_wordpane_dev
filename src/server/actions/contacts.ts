"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  ForbiddenError,
  requireTeamCompanyAccess,
  requireUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { db } from "@/lib/db";
import { contacts } from "@/lib/db/schema";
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
async function clearOtherPrimary(companyId: string, keepId: string) {
  await db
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
    const data = contactFormSchema.parse(input);
    await requireTeamCompanyAccess(user, data.companyId);

    // O primeiro contato da empresa vira o principal
    const [existing] = await db
      .select({ id: contacts.id })
      .from(contacts)
      .where(eq(contacts.companyId, data.companyId))
      .limit(1);

    const [created] = await db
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

    if (created.isPrimary) await clearOtherPrimary(data.companyId, created.id);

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
    const currentCompanyId = await getContactCompany(id);
    await requireTeamCompanyAccess(user, currentCompanyId);
    const data = contactFormSchema.parse(input);
    if (data.companyId !== currentCompanyId) {
      await requireTeamCompanyAccess(user, data.companyId);
    }

    await db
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
      .where(eq(contacts.id, id));

    if (data.isPrimary) await clearOtherPrimary(data.companyId, id);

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
    const companyId = await getContactCompany(id);
    await requireTeamCompanyAccess(user, companyId);
    // Oportunidades vinculadas mantêm nome/telefone/e-mail copiados
    await db.delete(contacts).where(eq(contacts.id, id));
    revalidateContacts(companyId);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

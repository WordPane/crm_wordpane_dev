"use server";

import { assertPortfolioCompany, lockTeamPortfolio } from "@/lib/access/team-write";
import { requireTeamModule } from "@/lib/access/module-guard";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  requireSuperAdmin,
  requireUser,
} from "@/lib/access/permissions";
import { ensureCustomer } from "@/lib/asaas/client";
import { db } from "@/lib/db";
import { adminCompanyAssignments, companies } from "@/lib/db/schema";
import { companyFormSchema } from "@/lib/validations/company";
import {
  actionError,
  nullIfEmpty,
  type ActionResult,
} from "@/server/actions/utils";

export async function createCompany(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "clientes");
    const data = companyFormSchema.parse(input);

    const created = await db.transaction(async tx => {
      const actor = await lockTeamPortfolio(tx, user, "clientes");
      const [created] = await tx
        .insert(companies)
        .values({
          razaoSocial: data.razaoSocial,
          nomeFantasia: nullIfEmpty(data.nomeFantasia),
          personType: data.personType,
          cnpj: nullIfEmpty(data.cnpj),
          inscricaoEstadual: nullIfEmpty(data.inscricaoEstadual),
          logradouro: nullIfEmpty(data.logradouro),
          numero: nullIfEmpty(data.numero),
          complemento: nullIfEmpty(data.complemento),
          bairro: nullIfEmpty(data.bairro),
          cidade: nullIfEmpty(data.cidade),
          estado: nullIfEmpty(data.estado),
          cep: nullIfEmpty(data.cep),
          pais: data.pais,
          telefone: nullIfEmpty(data.telefone),
          whatsapp: nullIfEmpty(data.whatsapp),
          site: nullIfEmpty(data.site),
          email: nullIfEmpty(data.email),
          status: data.status,
          invoiceEmission: data.invoiceEmission,
          observacoes: nullIfEmpty(data.observacoes),
        })
        .returning({ id: companies.id });

      // Admin (não super) passa a enxergar automaticamente a empresa que criou
      if (actor.role === "admin" && actor.mode !== "all") {
        await tx.insert(adminCompanyAssignments).values({
          adminId: user.id,
          companyId: created.id,
        });
      }

      return created;
    });

    revalidatePath("/admin/clientes");
    return { success: true, id: created.id };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe uma empresa cadastrada com este CNPJ.",
    });
  }
}

export async function updateCompany(
  id: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "clientes");
    const data = companyFormSchema.parse(input);

    const updated = await db.transaction(async tx => {
      const actor = await lockTeamPortfolio(tx, user, "clientes");
      assertPortfolioCompany(actor, id);
      const [updated] = await tx
        .update(companies)
        .set({
          razaoSocial: data.razaoSocial,
          nomeFantasia: nullIfEmpty(data.nomeFantasia),
          personType: data.personType,
          cnpj: nullIfEmpty(data.cnpj),
          inscricaoEstadual: nullIfEmpty(data.inscricaoEstadual),
          logradouro: nullIfEmpty(data.logradouro),
          numero: nullIfEmpty(data.numero),
          complemento: nullIfEmpty(data.complemento),
          bairro: nullIfEmpty(data.bairro),
          cidade: nullIfEmpty(data.cidade),
          estado: nullIfEmpty(data.estado),
          cep: nullIfEmpty(data.cep),
          pais: data.pais,
          telefone: nullIfEmpty(data.telefone),
          whatsapp: nullIfEmpty(data.whatsapp),
          site: nullIfEmpty(data.site),
          email: nullIfEmpty(data.email),
          status: data.status,
          invoiceEmission: data.invoiceEmission,
          observacoes: nullIfEmpty(data.observacoes),
          updatedAt: new Date(),
        })
        .where(eq(companies.id, id))
        .returning({ asaasCustomerId: companies.asaasCustomerId });

      return updated;
    });
    if (!updated) return { error: "Empresa não encontrada." };

    // Empresa já vinculada ao Asaas: sincroniza o cadastro lá também
    // (endereço é exigido na emissão de NFS-e). Best-effort — a emissão
    // da nota sincroniza de novo, então falha aqui não bloqueia o cadastro.
    if (updated.asaasCustomerId) {
      try {
        await ensureCustomer(id);
      } catch (error) {
        console.error(`Falha ao sincronizar empresa ${id} no Asaas:`, error);
      }
    }

    revalidatePath("/admin/clientes");
    revalidatePath(`/admin/clientes/${id}`);
    return { success: true };
  } catch (error) {
    return actionError(error, {
      uniqueMessage: "Já existe uma empresa cadastrada com este CNPJ.",
    });
  }
}

export async function deleteCompany(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);

    await db.delete(companies).where(eq(companies.id, id));

    revalidatePath("/admin/clientes");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

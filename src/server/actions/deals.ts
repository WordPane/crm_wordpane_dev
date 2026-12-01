"use server";

import { and, eq, or, sql, type SQL } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  assertCompanyAccess,
  ForbiddenError,
  requireTeam,
  requireUser,
  type SessionUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { db } from "@/lib/db";
import {
  adminCompanyAssignments,
  companies,
  contacts,
  dealStages,
  deals,
  quoteItems,
  quotes,
  services,
} from "@/lib/db/schema";
import { assertDealAccess } from "@/lib/queries/deals";
import {
  formatCurrency,
  formatDateTime,
  formatQuoteNumber,
} from "@/lib/utils/format";
import {
  contactChannelLabels,
  dealContactSchema,
  dealFormSchema,
  dealLostSchema,
  type DealFormValues,
} from "@/lib/validations/deal";
import { parseCurrencyToCents } from "@/lib/validations/quote";
import {
  actionError,
  normalizeEmail,
  nullIfEmpty,
  type ActionResult,
} from "@/server/actions/utils";

function revalidateDeals(id?: string) {
  revalidatePath("/admin/vendas");
  if (id) revalidatePath(`/admin/vendas/${id}`);
  revalidatePath("/admin/agenda");
}

async function getStage(stageId: string) {
  const [stage] = await db
    .select()
    .from(dealStages)
    .where(eq(dealStages.id, stageId))
    .limit(1);
  if (!stage) throw new ForbiddenError("Etapa do funil não encontrada.");
  return stage;
}

/**
 * Contato do cliente para a oportunidade: o escolhido no formulário ou,
 * quando o lead já tem empresa, um contato com o mesmo e-mail/nome — que
 * é criado se ainda não existir. Assim a empresa acumula seus contatos.
 */
async function resolveDealContact(data: DealFormValues): Promise<string | null> {
  if (!data.companyId) return null;
  if (data.contactId) {
    const [row] = await db
      .select({ companyId: contacts.companyId })
      .from(contacts)
      .where(eq(contacts.id, data.contactId))
      .limit(1);
    if (!row || row.companyId !== data.companyId) {
      throw new ForbiddenError("O contato escolhido não pertence a este cliente.");
    }
    return data.contactId;
  }

  const email = data.contactEmail ? normalizeEmail(data.contactEmail) : null;
  const match: SQL[] = [sql`lower(${contacts.name}) = lower(${data.contactName})`];
  if (email) match.push(eq(contacts.email, email));
  const [found] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.companyId, data.companyId), or(...match)))
    .limit(1);
  if (found) return found.id;

  const [first] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.companyId, data.companyId))
    .limit(1);
  const [created] = await db
    .insert(contacts)
    .values({
      companyId: data.companyId,
      name: data.contactName,
      email,
      phone: nullIfEmpty(data.contactPhone),
      position: nullIfEmpty(data.contactPosition),
      isPrimary: !first,
    })
    .returning({ id: contacts.id });
  revalidatePath("/admin/contatos");
  revalidatePath(`/admin/clientes/${data.companyId}`);
  return created.id;
}

function toColumns(data: DealFormValues) {
  return {
    title: data.title,
    contactName: data.contactName,
    contactEmail: data.contactEmail ? normalizeEmail(data.contactEmail) : null,
    contactPhone: nullIfEmpty(data.contactPhone),
    contactCompany: nullIfEmpty(data.contactCompany),
    contactPosition: nullIfEmpty(data.contactPosition),
    companyId: data.companyId || null,
    stageId: data.stageId,
    source: data.source,
    valueCents: parseCurrencyToCents(data.value) ?? 0,
    recurring: data.recurring,
    serviceId: data.serviceId || null,
    ownerId: data.ownerId || null,
    expectedCloseDate: data.expectedCloseDate || null,
    nextContactAt: data.nextContactAt ? new Date(data.nextContactAt) : null,
    notes: nullIfEmpty(data.notes),
  };
}

export async function createDeal(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeam(user);
    const data = dealFormSchema.parse(input);
    if (data.companyId) await assertCompanyAccess(user, data.companyId);
    const stage = await getStage(data.stageId);

    // Novo cartão entra no topo da coluna
    const [min] = await db
      .select({ value: sql<number>`coalesce(min(${deals.position}), 0)` })
      .from(deals)
      .where(eq(deals.stageId, stage.id));

    const values = toColumns(data);
    const contactId = await resolveDealContact(data);
    const [created] = await db
      .insert(deals)
      .values({
        ...values,
        contactId,
        ownerId: values.ownerId ?? user.id,
        position: min.value - 1,
        closedAt: stage.isFinal ? new Date() : null,
        createdBy: user.id,
      })
      .returning({ id: deals.id });

    await logActivity({
      actorId: user.id,
      companyId: values.companyId,
      entityType: "deal",
      entityId: created.id,
      action: "deal.created",
      metadata: { title: data.title, stage: stage.name },
    });

    revalidateDeals();
    return { success: true, id: created.id };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateDeal(
  id: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await assertDealAccess(user, id);
    const data = dealFormSchema.parse(input);
    if (data.companyId) await assertCompanyAccess(user, data.companyId);

    const [current] = await db
      .select({ stageId: deals.stageId, closedAt: deals.closedAt })
      .from(deals)
      .where(eq(deals.id, id))
      .limit(1);
    const stage = await getStage(data.stageId);
    const stageChanged = current?.stageId !== stage.id;
    const contactId = await resolveDealContact(data);

    await db
      .update(deals)
      .set({
        ...toColumns(data),
        contactId,
        ...(stageChanged
          ? { closedAt: stage.isFinal ? new Date() : null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(deals.id, id));

    await logActivity({
      actorId: user.id,
      companyId: data.companyId || null,
      entityType: "deal",
      entityId: id,
      action: stageChanged ? "deal.stage_changed" : "deal.updated",
      metadata: { title: data.title, to: stage.name },
    });

    revalidateDeals(id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Move a oportunidade de etapa (kanban). Etapa de perda exige motivo;
 * etapa final registra a data de fechamento.
 */
export async function moveDeal(
  id: string,
  stageId: string,
  lostReason?: string,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await assertDealAccess(user, id);
    const stage = await getStage(stageId);
    const isLost = stage.isFinal && !stage.isWon;
    const reason = isLost
      ? dealLostSchema.parse({ reason: lostReason ?? "" }).reason
      : null;

    const [current] = await db
      .select({
        title: deals.title,
        companyId: deals.companyId,
        stageName: dealStages.name,
      })
      .from(deals)
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(eq(deals.id, id))
      .limit(1);
    if (!current) return { error: "Oportunidade não encontrada." };

    const [min] = await db
      .select({ value: sql<number>`coalesce(min(${deals.position}), 0)` })
      .from(deals)
      .where(eq(deals.stageId, stage.id));

    await db
      .update(deals)
      .set({
        stageId: stage.id,
        position: min.value - 1,
        closedAt: stage.isFinal ? new Date() : null,
        lostReason: isLost ? reason : null,
        updatedAt: new Date(),
      })
      .where(eq(deals.id, id));

    await logActivity({
      actorId: user.id,
      companyId: current.companyId,
      entityType: "deal",
      entityId: id,
      action: stage.isFinal
        ? stage.isWon
          ? "deal.won"
          : "deal.lost"
        : "deal.stage_changed",
      metadata: {
        title: current.title,
        from: current.stageName ?? "Sem etapa",
        to: stage.name,
        ...(reason ? { reason } : {}),
      },
    });

    revalidateDeals(id);
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteDeal(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await assertDealAccess(user, id);
    const [deal] = await db
      .select({ createdBy: deals.createdBy })
      .from(deals)
      .where(eq(deals.id, id))
      .limit(1);
    if (user.role !== "super_admin" && deal?.createdBy !== user.id) {
      throw new ForbiddenError(
        "Só quem criou a oportunidade ou um super admin pode excluí-la.",
      );
    }
    await db.delete(deals).where(eq(deals.id, id));
    revalidateDeals();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Registra um contato com o lead (ligação, WhatsApp, e-mail, reunião ou
 * anotação) e, opcionalmente, agenda o próximo retorno.
 */
export async function logDealContact(
  id: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await assertDealAccess(user, id);
    const data = dealContactSchema.parse(input);
    const [deal] = await db
      .select({ companyId: deals.companyId })
      .from(deals)
      .where(eq(deals.id, id))
      .limit(1);

    const now = new Date();
    const nextContactAt =
      data.nextContactAt === "keep"
        ? undefined
        : data.nextContactAt
          ? new Date(data.nextContactAt)
          : null;

    await db
      .update(deals)
      .set({
        // Anotação não conta como contato com o cliente
        ...(data.channel !== "nota" ? { lastContactAt: now } : {}),
        ...(nextContactAt !== undefined
          ? { nextContactAt, followUpRemindedAt: null }
          : {}),
        updatedAt: now,
      })
      .where(eq(deals.id, id));

    await logActivity({
      actorId: user.id,
      companyId: deal?.companyId ?? null,
      entityType: "deal",
      entityId: id,
      action: data.channel === "nota" ? "deal.note" : "deal.contact",
      metadata: {
        text: data.text,
        channel: contactChannelLabels[data.channel],
        ...(nextContactAt
          ? { next: formatDateTime(nextContactAt) }
          : {}),
      },
    });

    revalidateDeals(id);
    revalidatePath("/admin/agenda");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Cria a empresa cliente a partir do contato (se ainda não houver). */
async function ensureDealCompany(
  user: SessionUser,
  dealId: string,
): Promise<string> {
  const result = await db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(deals)
      .where(eq(deals.id, dealId))
      .for("update");
    if (!deal) throw new ForbiddenError("Oportunidade não encontrada.");
    if (deal.companyId) return { existingId: deal.companyId } as const;

    const isCompany = !!deal.contactCompany;
    const [company] = await tx
      .insert(companies)
      .values({
        razaoSocial: deal.contactCompany || deal.contactName,
        personType: isCompany ? "pj" : "pf",
        email: deal.contactEmail,
        whatsapp: deal.contactPhone,
        telefone: deal.contactPhone,
        status: "ativo",
        observacoes: `Cliente criado a partir da oportunidade "${deal.title}".`,
      })
      .returning({ id: companies.id, razaoSocial: companies.razaoSocial });

    if (user.role === "admin") {
      await tx
        .insert(adminCompanyAssignments)
        .values({ adminId: user.id, companyId: company.id });
    }

    // O contato do lead vira o contato principal do novo cliente
    const [contact] = await tx
      .insert(contacts)
      .values({
        companyId: company.id,
        name: deal.contactName,
        email: deal.contactEmail,
        phone: deal.contactPhone,
        position: deal.contactPosition,
        isPrimary: true,
      })
      .returning({ id: contacts.id });

    await tx
      .update(deals)
      .set({ companyId: company.id, contactId: contact.id, updatedAt: new Date() })
      .where(eq(deals.id, dealId));
    return { company };
  });
  if (result.existingId !== undefined) return result.existingId;
  const company = result.company;

  await logActivity({
    actorId: user.id,
    companyId: company.id,
    entityType: "company",
    entityId: company.id,
    action: "company.created",
    metadata: { origin: "funil_vendas" },
  });
  await logActivity({
    actorId: user.id,
    companyId: company.id,
    entityType: "deal",
    entityId: dealId,
    action: "deal.converted",
    metadata: { company: company.razaoSocial },
  });

  revalidatePath("/admin/clientes");
  revalidatePath("/admin/contatos");
  return company.id;
}

/** Converte o contato da oportunidade em cliente (empresa). */
export async function convertDealToCompany(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await assertDealAccess(user, id);
    const companyId = await ensureDealCompany(user, id);
    revalidateDeals(id);
    return { success: true, id: companyId };
  } catch (error) {
    return actionError(error);
  }
}

/**
 * Gera um orçamento em rascunho a partir da oportunidade (cria o cliente
 * se preciso) com um item no valor estimado. Retorna o id do orçamento.
 */
export async function createQuoteFromDeal(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await assertDealAccess(user, id);

    const companyId = await ensureDealCompany(user, id);
    await assertCompanyAccess(user, companyId);
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx.select({
        title: deals.title,
        valueCents: deals.valueCents,
        serviceId: deals.serviceId,
        serviceName: services.name,
        quoteId: deals.quoteId,
        companyId: deals.companyId,
      }).from(deals)
        .leftJoin(services, eq(deals.serviceId, services.id))
        .where(eq(deals.id, id))
        .for("update", { of: deals });
      if (!deal || deal.companyId !== companyId) throw new ForbiddenError("A oportunidade foi alterada. Atualize a página.");
      if (deal.quoteId) return { existingId: deal.quoteId } as const;

      const [created] = await tx
        .insert(quotes)
        .values({
          companyId,
          title: deal.title,
          totalCents: deal.valueCents,
          createdBy: user.id,
        })
        .returning({ id: quotes.id, number: quotes.number });
      await tx.insert(quoteItems).values({
        quoteId: created.id,
        serviceId: deal.serviceId,
        description: deal.serviceName ?? deal.title,
        quantity: "1",
        unitPriceCents: deal.valueCents,
        totalCents: deal.valueCents,
        position: 0,
      });
      await tx
        .update(deals)
        .set({ quoteId: created.id, updatedAt: new Date() })
        .where(and(eq(deals.id, id)));
      return { quote: created, deal };
    });
    if (result.existingId !== undefined) return { success: true, id: result.existingId };
    const { quote, deal } = result;
    const number = formatQuoteNumber(quote.number);
    await logActivity({
      actorId: user.id,
      companyId,
      entityType: "quote",
      entityId: quote.id,
      action: "quote.created",
      metadata: {
        number,
        title: deal.title,
        total: formatCurrency(deal.valueCents),
      },
    });
    await logActivity({
      actorId: user.id,
      companyId,
      entityType: "deal",
      entityId: id,
      action: "deal.quote_created",
      metadata: { number },
    });

    revalidateDeals(id);
    revalidatePath("/admin/orcamentos");
    return { success: true, id: quote.id };
  } catch (error) {
    return actionError(error);
  }
}

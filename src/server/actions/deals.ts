"use server";

import { hasTeamModule } from "@/lib/access/team-modules";
import { assertPortfolioCompany, lockTeamPortfolio, type TeamPortfolio } from "@/lib/access/team-write";
import { requireTeamModule } from "@/lib/access/module-guard";
import { and, eq, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  assertCompanyAccess,
  ForbiddenError,
  requireUser,
  type SessionUser,
} from "@/lib/access/permissions";
import { logActivity } from "@/lib/activities";
import { db, type DB } from "@/lib/db";
import {
  adminCompanyAssignments,
  companies,
  contacts,
  dealStages,
  deals,
  meetings,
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

type DealTransaction = Parameters<Parameters<DB["transaction"]>[0]>[0];

async function lockedDeal(tx: DealTransaction, actor: TeamPortfolio, id: string) {
  const [deal] = await tx.select().from(deals).where(eq(deals.id, id)).for("update");
  if (!deal) throw new ForbiddenError("Oportunidade não encontrada.");
  const own = deal.ownerId === actor.id || deal.createdBy === actor.id;
  if (actor.role !== "super_admin" && !(own && (actor.mode === "legacy" || !deal.companyId))) {
    if (!deal.companyId) throw new ForbiddenError();
    assertPortfolioCompany(actor, deal.companyId);
  }
  return deal;
}

function revalidateDeals(id?: string) {
  revalidatePath("/admin/vendas");
  if (id) revalidatePath(`/admin/vendas/${id}`);
  revalidatePath("/admin/agenda");
}

async function getStage(stageId: string, tx: DealTransaction) {
  const [stage] = await tx.select().from(dealStages).where(eq(dealStages.id, stageId)).for("share");
  if (!stage) throw new ForbiddenError("Etapa do funil não encontrada.");
  return stage;
}

/**
 * Contato do cliente para a oportunidade: o escolhido no formulário ou,
 * quando o lead já tem empresa, um contato com o mesmo e-mail/nome — que
 * é criado se ainda não existir. Assim a empresa acumula seus contatos.
 */
async function resolveDealContact(
  tx: DealTransaction, actor: TeamPortfolio, data: DealFormValues,
  existing?: { companyId: string | null; contactId: string | null },
): Promise<string | null> {
  if (!data.companyId) return null;
  if (!hasTeamModule(actor, "contatos")) {
    return existing?.companyId === data.companyId ? existing.contactId : null;
  }
  // Mesma trava da manutenção de contatos: criação do primeiro contato e mudanças de empresa.
  await tx.select({ id: companies.id }).from(companies).where(eq(companies.id, data.companyId)).for("update");
  if (data.contactId) {
    const [row] = await tx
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
  const [found] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.companyId, data.companyId), or(...match)))
    .limit(1);
  if (found) return found.id;

  const [first] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.companyId, data.companyId))
    .limit(1);
  const [created] = await tx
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
    requireTeamModule(user, "vendas");
    const data = dealFormSchema.parse(input);
    const values = toColumns(data);
    const { created, stage } = await db.transaction(async tx => {
      const actor = await lockTeamPortfolio(tx, user, "vendas");
      const stage = await getStage(data.stageId, tx);
      if (!stage.active) throw new ForbiddenError("Selecione uma etapa ativa do funil.");
      if (data.companyId) assertPortfolioCompany(actor, data.companyId);
      const contactId = await resolveDealContact(tx, actor, data);
      const [min] = await tx.select({ value: sql<number>`coalesce(min(${deals.position}), 0)` })
        .from(deals).where(eq(deals.stageId, stage.id));
      const [created] = await tx.insert(deals).values({
        ...values, pipelineId: stage.pipelineId, contactId, ownerId: values.ownerId ?? actor.id,
        position: min.value - 1, closedAt: stage.isFinal ? new Date() : null, createdBy: actor.id,
      }).returning({ id: deals.id });
      return { created, stage };
    });

    await logActivity({
      actorId: user.id,
      companyId: values.companyId,
      entityType: "deal",
      entityId: created.id,
      action: "deal.created",
      metadata: { title: data.title, stage: stage.name },
    });

    revalidateDeals();
    if (data.companyId) {
      revalidatePath("/admin/contatos");
      revalidatePath(`/admin/clientes/${data.companyId}`);
    }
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
    requireTeamModule(user, "vendas");
    const data = dealFormSchema.parse(input);
    const { changed: stageChanged, stage } = await db.transaction(async tx => {
      const actor = await lockTeamPortfolio(tx, user, "vendas");
      if (data.companyId) assertPortfolioCompany(actor, data.companyId);
      const current = await lockedDeal(tx, actor, id);
      const stage = await getStage(data.stageId, tx);
      if (!stage.active && current.stageId !== stage.id) throw new ForbiddenError("Selecione uma etapa ativa do funil.");
      if (current.quoteId && current.companyId !== (data.companyId || null)) {
        throw new ForbiddenError("A oportunidade já possui um orçamento. Mantenha a empresa do orçamento.");
      }
      const changed = current.stageId !== stage.id;
      const contactId = await resolveDealContact(tx, actor, data, current);
      await tx.update(deals).set({
        ...toColumns(data), pipelineId: stage.pipelineId, contactId,
        ...(changed ? { closedAt: stage.isFinal ? new Date() : null } : {}),
        updatedAt: new Date(),
      }).where(eq(deals.id, id));
      return { changed, stage };
    });

    await logActivity({
      actorId: user.id,
      companyId: data.companyId || null,
      entityType: "deal",
      entityId: id,
      action: stageChanged ? "deal.stage_changed" : "deal.updated",
      metadata: { title: data.title, to: stage.name },
    });

    if (data.companyId) {
      revalidatePath("/admin/contatos");
      revalidatePath(`/admin/clientes/${data.companyId}`);
    }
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
    requireTeamModule(user, "vendas");
    await db.transaction(async tx => {
      const actor = await lockTeamPortfolio(tx, user, "vendas");
      const current = await lockedDeal(tx, actor, id);
      const stage = await getStage(stageId, tx);
      if (!stage.active) throw new ForbiddenError("Selecione uma etapa ativa do funil.");
      const isLost = stage.isFinal && !stage.isWon;
      const reason = isLost ? dealLostSchema.parse({ reason: lostReason ?? "" }).reason : null;
      if (current.pipelineId !== stage.pipelineId) throw new ForbiddenError("Edite a oportunidade para escolher outro funil.");
      const [oldStage] = current.stageId ? await tx.select({ name: dealStages.name }).from(dealStages)
        .where(eq(dealStages.id, current.stageId)) : [];
      const [min] = await tx
        .select({ value: sql<number>`coalesce(min(${deals.position}), 0)` })
        .from(deals)
        .where(eq(deals.stageId, stage.id));

      await tx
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
          from: oldStage?.name ?? "Sem etapa",
          to: stage.name,
          ...(reason ? { reason } : {}),
        },
      }, tx);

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
    requireTeamModule(user, "vendas");
    await db.transaction(async tx => {
      const actor = await lockTeamPortfolio(tx, user, "vendas");
      const deal = await lockedDeal(tx, actor, id);
      if (actor.role !== "super_admin" && deal.createdBy !== actor.id) {
        throw new ForbiddenError("Só quem criou a oportunidade ou um super admin pode excluí-la.");
      }
      // Eventos já vinculados a uma agenda Google continuam gerenciáveis pela Agenda.
      await tx.update(meetings).set({ dealId: null })
        .where(and(eq(meetings.dealId, id), isNotNull(meetings.googleAccountSub)));
      await tx.delete(deals).where(eq(deals.id, id));
    });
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
    requireTeamModule(user, "vendas");
    const data = dealContactSchema.parse(input);
    const now = new Date();
    const nextContactAt =
      data.nextContactAt === "keep"
        ? undefined
        : data.nextContactAt
          ? new Date(data.nextContactAt)
          : null;

    await db.transaction(async tx => {
      const actor = await lockTeamPortfolio(tx, user, "vendas");
      const deal = await lockedDeal(tx, actor, id);
      await tx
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
        companyId: deal.companyId,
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
      }, tx);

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
    const actor = await lockTeamPortfolio(tx, user, "vendas");
    const deal = await lockedDeal(tx, actor, dealId);
    if (deal.companyId) {
      assertPortfolioCompany(actor, deal.companyId);
      return { existingId: deal.companyId } as const;
    }
    if (!hasTeamModule(actor, "clientes") || !hasTeamModule(actor, "contatos")) {
      throw new ForbiddenError("Para converter o lead, é preciso acesso a Clientes e Contatos.");
    }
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

    if (actor.role === "admin" && actor.mode !== "all") {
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
    requireTeamModule(user, "vendas");
    requireTeamModule(user, "clientes");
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
    requireTeamModule(user, "vendas");
    requireTeamModule(user, "orcamentos");
    await assertDealAccess(user, id);

    const companyId = await ensureDealCompany(user, id);
    await assertCompanyAccess(user, companyId);
    const result = await db.transaction(async (tx) => {
      const actor = await lockTeamPortfolio(tx, user, "orcamentos");
      if (!hasTeamModule(actor, "vendas")) throw new ForbiddenError();
      assertPortfolioCompany(actor, companyId);
      await lockedDeal(tx, actor, id);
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
      if (deal.quoteId) {
        const [existing] = await tx.select({ id: quotes.id }).from(quotes)
          .where(and(eq(quotes.id, deal.quoteId), eq(quotes.companyId, companyId))).for("share");
        if (!existing) throw new ForbiddenError("O orçamento vinculado pertence a outra empresa. Verifique o vínculo com a administração.");
        return { existingId: existing.id } as const;
      }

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

import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  ForbiddenError,
  getAssignedCompanyIds,
  requireTeam,
  type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import {
  activities,
  companies,
  dealStages,
  deals,
  quotes,
  services,
  users,
  type Deal,
  type DealStage,
  type LeadMeta,
} from "@/lib/db/schema";
import type { ActivityItem } from "@/lib/queries/activities";

/**
 * Funil de vendas. Super admin vê todas as oportunidades; admin vê as
 * que são dele (responsável ou criador) e as das empresas atribuídas.
 */

export async function dealScope(user: SessionUser): Promise<SQL | undefined> {
  requireTeam(user);
  if (user.role === "super_admin") return undefined;
  const companyIds = await getAssignedCompanyIds(user.id);
  const conditions: SQL[] = [
    eq(deals.ownerId, user.id),
    eq(deals.createdBy, user.id),
  ];
  if (companyIds.length > 0) conditions.push(inArray(deals.companyId, companyIds));
  return or(...conditions);
}

/** Garante que o usuário enxerga a oportunidade. */
export async function assertDealAccess(
  user: SessionUser,
  dealId: string,
): Promise<void> {
  const scope = await dealScope(user);
  const [row] = await db
    .select({ id: deals.id })
    .from(deals)
    .where(scope ? and(eq(deals.id, dealId), scope) : eq(deals.id, dealId))
    .limit(1);
  if (!row) throw new ForbiddenError();
}

export type DealStageOption = Pick<
  DealStage,
  "id" | "name" | "color" | "position" | "isFinal" | "isWon"
>;

/** Etapas ativas do funil, na ordem configurada. */
export async function listDealStages(): Promise<DealStageOption[]> {
  return db
    .select({
      id: dealStages.id,
      name: dealStages.name,
      color: dealStages.color,
      position: dealStages.position,
      isFinal: dealStages.isFinal,
      isWon: dealStages.isWon,
    })
    .from(dealStages)
    .where(eq(dealStages.active, true))
    .orderBy(asc(dealStages.position), asc(dealStages.name));
}

export type DealListItem = {
  id: string;
  number: number;
  title: string;
  contactName: string;
  contactCompany: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  companyId: string | null;
  companyName: string | null;
  stageId: string | null;
  source: Deal["source"];
  valueCents: number;
  recurring: boolean;
  ownerId: string | null;
  ownerName: string | null;
  expectedCloseDate: string | null;
  nextContactAt: Date | null;
  position: number;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DealFilters = {
  q?: string;
  ownerId?: string;
  source?: Deal["source"];
};

const companyName = sql<string | null>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`;

/** Oportunidades visíveis (todas as etapas), mais recentes primeiro. */
export async function listDeals(
  user: SessionUser,
  filters: DealFilters = {},
): Promise<DealListItem[]> {
  const scope = await dealScope(user);
  const conditions: SQL[] = [];
  if (scope) conditions.push(scope);
  if (filters.ownerId) conditions.push(eq(deals.ownerId, filters.ownerId));
  if (filters.source) conditions.push(eq(deals.source, filters.source));
  if (filters.q) {
    const term = `%${filters.q}%`;
    conditions.push(
      or(
        ilike(deals.title, term),
        ilike(deals.contactName, term),
        ilike(deals.contactCompany, term),
        ilike(deals.contactEmail, term),
        ilike(deals.contactPhone, term),
        ilike(companies.razaoSocial, term),
        ilike(companies.nomeFantasia, term),
      )!,
    );
  }

  return db
    .select({
      id: deals.id,
      number: deals.number,
      title: deals.title,
      contactName: deals.contactName,
      contactCompany: deals.contactCompany,
      contactPhone: deals.contactPhone,
      contactEmail: deals.contactEmail,
      companyId: deals.companyId,
      companyName,
      stageId: deals.stageId,
      source: deals.source,
      valueCents: deals.valueCents,
      recurring: deals.recurring,
      ownerId: deals.ownerId,
      ownerName: users.name,
      expectedCloseDate: deals.expectedCloseDate,
      nextContactAt: deals.nextContactAt,
      position: deals.position,
      closedAt: deals.closedAt,
      createdAt: deals.createdAt,
      updatedAt: deals.updatedAt,
    })
    .from(deals)
    .leftJoin(companies, eq(deals.companyId, companies.id))
    .leftJoin(users, eq(deals.ownerId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(deals.position), desc(deals.createdAt));
}

export type DealDetail = DealListItem & {
  lastContactAt: Date | null;
  leadMeta: LeadMeta | null;
  contactPosition: string | null;
  notes: string | null;
  lostReason: string | null;
  serviceId: string | null;
  serviceName: string | null;
  quoteId: string | null;
  quoteNumber: number | null;
  quoteStatus: string | null;
  createdById: string | null;
  createdByName: string | null;
  stage: DealStageOption | null;
};

/** Oportunidade completa — null quando não existe ou está fora do escopo. */
export async function getDeal(
  user: SessionUser,
  dealId: string,
): Promise<DealDetail | null> {
  const scope = await dealScope(user);
  const creator = alias(users, "creator");

  const [row] = await db
    .select({
      id: deals.id,
      number: deals.number,
      title: deals.title,
      contactName: deals.contactName,
      contactCompany: deals.contactCompany,
      contactPhone: deals.contactPhone,
      contactEmail: deals.contactEmail,
      contactPosition: deals.contactPosition,
      companyId: deals.companyId,
      companyName,
      stageId: deals.stageId,
      source: deals.source,
      valueCents: deals.valueCents,
      recurring: deals.recurring,
      ownerId: deals.ownerId,
      ownerName: users.name,
      expectedCloseDate: deals.expectedCloseDate,
      nextContactAt: deals.nextContactAt,
      position: deals.position,
      closedAt: deals.closedAt,
      createdAt: deals.createdAt,
      updatedAt: deals.updatedAt,
      notes: deals.notes,
      lastContactAt: deals.lastContactAt,
      leadMeta: deals.leadMeta,
      lostReason: deals.lostReason,
      serviceId: deals.serviceId,
      serviceName: services.name,
      quoteId: deals.quoteId,
      quoteNumber: quotes.number,
      quoteStatus: quotes.status,
      createdById: deals.createdBy,
      createdByName: creator.name,
      stageName: dealStages.name,
      stageColor: dealStages.color,
      stagePosition: dealStages.position,
      stageIsFinal: dealStages.isFinal,
      stageIsWon: dealStages.isWon,
    })
    .from(deals)
    .leftJoin(companies, eq(deals.companyId, companies.id))
    .leftJoin(users, eq(deals.ownerId, users.id))
    .leftJoin(creator, eq(deals.createdBy, creator.id))
    .leftJoin(services, eq(deals.serviceId, services.id))
    .leftJoin(quotes, eq(deals.quoteId, quotes.id))
    .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
    .where(scope ? and(eq(deals.id, dealId), scope) : eq(deals.id, dealId))
    .limit(1);

  if (!row) return null;
  const {
    stageName,
    stageColor,
    stagePosition,
    stageIsFinal,
    stageIsWon,
    ...rest
  } = row;
  return {
    ...rest,
    stage:
      row.stageId && stageName
        ? {
            id: row.stageId,
            name: stageName,
            color: stageColor!,
            position: stagePosition!,
            isFinal: stageIsFinal!,
            isWon: stageIsWon!,
          }
        : null,
  };
}

export type DealSummary = {
  openCount: number;
  openValueCents: number;
  wonMonthCount: number;
  wonMonthValueCents: number;
  /** Ganhas ÷ (ganhas + perdidas) nos últimos 90 dias; null sem dados. */
  conversionRate: number | null;
  /** Follow-ups atrasados (próximo contato no passado, oportunidade aberta). */
  overdueFollowUps: number;
  /** Oportunidades criadas nos últimos 7 dias (todas as origens). */
  newLast7Days: number;
  /** Das novas, quantas vieram do formulário do site. */
  newFromSiteLast7Days: number;
};

/** Indicadores do topo do funil. */
export async function getDealSummary(user: SessionUser): Promise<DealSummary> {
  const scope = await dealScope(user);
  const where = (extra: SQL) => (scope ? and(scope, extra) : extra);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const openCondition = or(isNull(deals.stageId), eq(dealStages.isFinal, false))!;

  const [[open], [wonMonth], [closed90], [overdue], [recent]] = await Promise.all([
    db
      .select({
        count: sql<number>`count(*)::int`,
        value: sql<number>`coalesce(sum(${deals.valueCents}), 0)::int`,
      })
      .from(deals)
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(where(openCondition)),
    db
      .select({
        count: sql<number>`count(*)::int`,
        value: sql<number>`coalesce(sum(${deals.valueCents}), 0)::int`,
      })
      .from(deals)
      .innerJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(
        where(
          and(
            eq(dealStages.isWon, true),
            eq(dealStages.isFinal, true),
            gte(deals.closedAt, monthStart),
          )!,
        ),
      ),
    db
      .select({
        won: sql<number>`count(*) filter (where ${dealStages.isWon})::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(deals)
      .innerJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(
        where(
          and(eq(dealStages.isFinal, true), gte(deals.closedAt, ninetyDaysAgo))!,
        ),
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(deals)
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(
        where(and(openCondition, sql`${deals.nextContactAt} < now()`)!),
      ),
    db
      .select({
        total: sql<number>`count(*)::int`,
        site: sql<number>`count(*) filter (where ${deals.source} = 'site')::int`,
      })
      .from(deals)
      .where(where(gte(deals.createdAt, sevenDaysAgo))),
  ]);

  return {
    openCount: open.count,
    openValueCents: open.value,
    wonMonthCount: wonMonth.count,
    wonMonthValueCents: wonMonth.value,
    conversionRate: closed90.total > 0 ? closed90.won / closed90.total : null,
    overdueFollowUps: overdue.count,
    newLast7Days: recent.total,
    newFromSiteLast7Days: recent.site,
  };
}

/** Empresas visíveis para vincular a uma oportunidade. */
export async function listDealCompanyOptions(
  user: SessionUser,
): Promise<{ id: string; name: string }[]> {
  requireTeam(user);
  const ids =
    user.role === "super_admin" ? null : await getAssignedCompanyIds(user.id);
  if (ids && ids.length === 0) return [];
  const rows = await db
    .select({
      id: companies.id,
      razaoSocial: companies.razaoSocial,
      nomeFantasia: companies.nomeFantasia,
    })
    .from(companies)
    .where(ids ? inArray(companies.id, ids) : undefined)
    .orderBy(asc(companies.razaoSocial));
  return rows.map((r) => ({ id: r.id, name: r.nomeFantasia || r.razaoSocial }));
}

/** Serviços ativos do catálogo (interesse do lead). */
export async function listDealServiceOptions(): Promise<
  { id: string; name: string }[]
> {
  return db
    .select({ id: services.id, name: services.name })
    .from(services)
    .where(eq(services.active, true))
    .orderBy(asc(services.name));
}

/** Histórico da oportunidade (timeline). */
export async function listDealActivities(
  user: SessionUser,
  dealId: string,
): Promise<ActivityItem[]> {
  await assertDealAccess(user, dealId);
  const rows = await db
    .select({
      id: activities.id,
      action: activities.action,
      entityType: activities.entityType,
      entityId: activities.entityId,
      projectId: activities.projectId,
      metadata: activities.metadata,
      createdAt: activities.createdAt,
      actorId: users.id,
      actorName: users.name,
      actorRole: users.role,
    })
    .from(activities)
    .leftJoin(users, eq(activities.actorId, users.id))
    .where(and(eq(activities.entityType, "deal"), eq(activities.entityId, dealId)))
    .orderBy(desc(activities.createdAt))
    .limit(100);

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    projectId: r.projectId,
    metadata: (r.metadata as Record<string, unknown> | null) ?? null,
    createdAt: r.createdAt,
    actor: r.actorId
      ? { id: r.actorId, name: r.actorName!, role: r.actorRole! }
      : null,
  }));
}

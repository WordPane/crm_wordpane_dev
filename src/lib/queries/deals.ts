import { meetingScope } from "@/lib/access/meeting-scope";
import { hasTeamModule } from "@/lib/access/team-modules";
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
  inColumn,
  visibleCompanyIds,
  requireTeam,
  type SessionUser,
} from "@/lib/access/permissions";
import { getAdminPortfolio } from "@/lib/access/company-portfolio";
import { db } from "@/lib/db";
import {
  activities,
  companies,
  dealPipelines,
  dealStages,
  deals,
  meetings,
  quotes,
  services,
  users,
  type Deal,
  type DealStage,
  type LeadMeta,
} from "@/lib/db/schema";
import { scoreLead, type LeadScore } from "@/lib/deals/score";
import type { ActivityItem } from "@/lib/queries/activities";
import { tagsByDeal, type TagItem } from "@/lib/queries/tags";

/**
 * Funil de vendas. Super admin vê todas as oportunidades; admin vê as
 * que são dele (responsável ou criador) e as das empresas atribuídas.
 */

export async function dealScope(user: SessionUser): Promise<SQL | undefined> {
  requireTeam(user);
  if (user.role === "super_admin") return undefined;
  const { mode, companyIds } = await getAdminPortfolio(user.id);
  const own = or(eq(deals.ownerId, user.id), eq(deals.createdBy, user.id));
  return or(inColumn(deals.companyId, companyIds), mode === "legacy" ? own : and(isNull(deals.companyId), own));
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
  "id" | "pipelineId" | "name" | "color" | "position" | "isFinal" | "isWon" | "probability"
>;

export async function listDealPipelines() {
  return db.select({ id: dealPipelines.id, name: dealPipelines.name }).from(dealPipelines)
    .orderBy(asc(dealPipelines.createdAt), asc(dealPipelines.id));
}

/** Etapas ativas do funil, na ordem configurada. */
export async function listDealStages(pipelineId?: string): Promise<DealStageOption[]> {
  return db
    .select({
      id: dealStages.id,
      pipelineId: dealStages.pipelineId,
      name: dealStages.name,
      color: dealStages.color,
      position: dealStages.position,
      isFinal: dealStages.isFinal,
      isWon: dealStages.isWon,
      probability: dealStages.probability,
    })
    .from(dealStages)
    .where(and(eq(dealStages.active, true), pipelineId ? eq(dealStages.pipelineId, pipelineId) : undefined))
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
  contactId: string | null;
  stageId: string | null;
  pipelineId: string;
  source: Deal["source"];
  valueCents: number;
  recurring: boolean;
  ownerId: string | null;
  ownerName: string | null;
  expectedCloseDate: string | null;
  nextContactAt: Date | null;
  lastContactAt: Date | null;
  position: number;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  tags: TagItem[];
  /** Pontuação do lead (null quando a oportunidade já foi encerrada). */
  score: LeadScore | null;
};

export type DealFilters = {
  pipelineId?: string;
  q?: string;
  ownerId?: string;
  source?: Deal["source"];
  companyId?: string;
};

/** Há reunião agendada daqui para a frente com este lead. */
async function upcomingMeetingForScore(user: SessionUser) {
  if (!hasTeamModule(user, "agenda")) return sql<boolean>`false`;
  const scope = await meetingScope(user);
  return sql<boolean>`exists (select 1 from ${meetings} where ${meetings.dealId} = ${deals.id}
    and ${meetings.status} = 'agendada' and ${meetings.startsAt} > now() and ${scope ?? sql`true`})`;
}

type ScoreFields = Omit<DealListItem, "tags" | "score"> & {
  hasUpcomingMeeting: boolean;
  stageProbability: number | null;
  stageIsFinal: boolean | null;
};

/** Junta etiquetas e pontuação às linhas da consulta. */
async function enrichDeals<T extends ScoreFields>(
  rows: T[],
): Promise<(Omit<T, "hasUpcomingMeeting" | "stageProbability" | "stageIsFinal"> & Pick<DealListItem, "tags" | "score">)[]> {
  const tagMap = await tagsByDeal(rows.map((r) => r.id));
  const now = Date.now();
  return rows.map(({ hasUpcomingMeeting, stageProbability, stageIsFinal, ...row }) => ({
    ...row,
    tags: tagMap.get(row.id) ?? [],
    score:
      row.closedAt || stageIsFinal
        ? null
        : scoreLead(
            {
              ...row,
              hasUpcomingMeeting,
              stageProbability: stageProbability ?? 0,
            },
            now,
          ),
  }));
}

const companyName = sql<string | null>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`;

/** Oportunidades visíveis (todas as etapas), mais recentes primeiro. */
export async function listDeals(
  user: SessionUser,
  filters: DealFilters = {},
): Promise<DealListItem[]> {
  const scope = await dealScope(user);
  const conditions: SQL[] = [];
  if (scope) conditions.push(scope);
  if (filters.pipelineId) conditions.push(eq(deals.pipelineId, filters.pipelineId));
  if (filters.ownerId) conditions.push(eq(deals.ownerId, filters.ownerId));
  if (filters.source) conditions.push(eq(deals.source, filters.source));
  if (filters.companyId) conditions.push(eq(deals.companyId, filters.companyId));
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
      contactId: deals.contactId,
      stageId: deals.stageId,
      pipelineId: deals.pipelineId,
      source: deals.source,
      valueCents: deals.valueCents,
      recurring: deals.recurring,
      ownerId: deals.ownerId,
      ownerName: users.name,
      expectedCloseDate: deals.expectedCloseDate,
      nextContactAt: deals.nextContactAt,
      lastContactAt: deals.lastContactAt,
      position: deals.position,
      closedAt: deals.closedAt,
      createdAt: deals.createdAt,
      updatedAt: deals.updatedAt,
      hasUpcomingMeeting: await upcomingMeetingForScore(user),
      stageProbability: dealStages.probability,
      stageIsFinal: dealStages.isFinal,
    })
    .from(deals)
    .leftJoin(companies, eq(deals.companyId, companies.id))
    .leftJoin(users, eq(deals.ownerId, users.id))
    .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(deals.position), desc(deals.createdAt))
    .then(enrichDeals);
}

export type DealDetail = DealListItem & {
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
  const quoteCompanyIds = hasTeamModule(user, "orcamentos") ? await visibleCompanyIds(user) : [];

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
      contactId: deals.contactId,
      stageId: deals.stageId,
      pipelineId: deals.pipelineId,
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
      quoteId: quotes.id,
      quoteNumber: quotes.number,
      quoteStatus: quotes.status,
      createdById: deals.createdBy,
      createdByName: creator.name,
      stageName: dealStages.name,
      stageColor: dealStages.color,
      stagePosition: dealStages.position,
      stageIsFinal: dealStages.isFinal,
      stageIsWon: dealStages.isWon,
      stageProbability: dealStages.probability,
      hasUpcomingMeeting: await upcomingMeetingForScore(user),
    })
    .from(deals)
    .leftJoin(companies, eq(deals.companyId, companies.id))
    .leftJoin(users, eq(deals.ownerId, users.id))
    .leftJoin(creator, eq(deals.createdBy, creator.id))
    .leftJoin(services, eq(deals.serviceId, services.id))
    .leftJoin(quotes, and(eq(deals.quoteId, quotes.id), eq(deals.companyId, quotes.companyId),
      quoteCompanyIds ? inColumn(quotes.companyId, quoteCompanyIds) : undefined))
    .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
    .where(scope ? and(eq(deals.id, dealId), scope) : eq(deals.id, dealId))
    .limit(1);

  if (!row) return null;
  const [enriched] = await enrichDeals([row]);
  const {
    stageName,
    stageColor,
    stagePosition,
    stageIsWon,
    ...rest
  } = enriched;
  return {
    ...rest,
    stage:
      row.stageId && stageName
        ? {
            id: row.stageId,
            pipelineId: row.pipelineId,
            name: stageName,
            color: stageColor!,
            position: stagePosition!,
            isFinal: row.stageIsFinal!,
            isWon: stageIsWon!,
            probability: row.stageProbability ?? 0,
          }
        : null,
  };
}

export type DealSummary = {
  openCount: number;
  openValueCents: number;
  /** Valor em aberto × chance de fechar da etapa. */
  weightedValueCents: number;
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

const openCondition = or(isNull(deals.stageId), eq(dealStages.isFinal, false))!;
const dealTotal = sql`coalesce(sum(${deals.valueCents}), 0)`.mapWith(Number);
const weightedDealTotal = sql`coalesce(round(sum(${deals.valueCents}::numeric * coalesce(${dealStages.probability}, 0) / 100)), 0)`.mapWith(Number);

function openDeals(scope: SQL | undefined) {
  return db
    .select({
      count: sql<number>`count(*)::int`,
      value: dealTotal,
      weighted: weightedDealTotal,
    })
    .from(deals)
    .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
    .where(and(scope, openCondition));
}

export async function getOpenDealSummary(user: SessionUser) {
  const [summary] = await openDeals(await dealScope(user));
  return summary;
}

/** Indicadores do topo do funil. */
export async function getDealSummary(user: SessionUser, pipelineId?: string): Promise<DealSummary> {
  const scope = and(await dealScope(user), pipelineId ? eq(deals.pipelineId, pipelineId) : undefined);
  const where = (extra: SQL) => (scope ? and(scope, extra) : extra);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [[open], [wonMonth], [closed90], [overdue], [recent]] = await Promise.all([
    openDeals(scope),
    db
      .select({
        count: sql<number>`count(*)::int`,
        value: dealTotal,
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
    weightedValueCents: open.weighted,
    wonMonthCount: wonMonth.count,
    wonMonthValueCents: wonMonth.value,
    conversionRate: closed90.total > 0 ? closed90.won / closed90.total : null,
    overdueFollowUps: overdue.count,
    newLast7Days: recent.total,
    newFromSiteLast7Days: recent.site,
  };
}

export type ForecastBucket = {
  /** "atrasadas", "sem_data" ou o mês no formato AAAA-MM. */
  key: string;
  count: number;
  valueCents: number;
  weightedValueCents: number;
};

/**
 * Previsão de vendas: oportunidades abertas agrupadas pela data prevista
 * de fechamento (previsão vencida, próximos 3 meses e sem data).
 */
export async function getDealForecast(user: SessionUser, pipelineId?: string): Promise<ForecastBucket[]> {
  const scope = and(await dealScope(user), pipelineId ? eq(deals.pipelineId, pipelineId) : undefined);
  const bucket = sql<string>`case
    when ${deals.expectedCloseDate} is null then 'sem_data'
    when ${deals.expectedCloseDate} < current_date then 'atrasadas'
    else to_char(${deals.expectedCloseDate}, 'YYYY-MM') end`;

  const rows = await db
    .select({
      key: bucket,
      count: sql<number>`count(*)::int`,
      valueCents: dealTotal,
      weightedValueCents: weightedDealTotal,
    })
    .from(deals)
    .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
    .where(scope ? and(scope, openCondition) : openCondition)
    .groupBy(bucket);

  const byKey = new Map(rows.map((r) => [r.key, r]));
  const now = new Date();
  const months = [0, 1, 2].map((offset) => {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const empty = (key: string): ForecastBucket => ({
    key,
    count: 0,
    valueCents: 0,
    weightedValueCents: 0,
  });
  return ["atrasadas", ...months, "sem_data"].map((key) => byKey.get(key) ?? empty(key));
}

/** Empresas visíveis para vincular a uma oportunidade. */
export async function listDealCompanyOptions(
  user: SessionUser,
): Promise<{ id: string; name: string }[]> {
  requireTeam(user);
  const ids = await visibleCompanyIds(user);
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

  const visibleRows = rows.filter((r) => {
    if (r.action.startsWith("deal.meeting")) return hasTeamModule(user, "agenda");
    if (r.action.includes("quote")) return hasTeamModule(user, "orcamentos");
    return true;
  });
  return visibleRows.map((r) => ({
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

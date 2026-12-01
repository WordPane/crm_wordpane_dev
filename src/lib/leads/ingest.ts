import "server-only";

import { DEFAULT_PIPELINE_ID } from "@/lib/deals/pipelines";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";

import { logActivity } from "@/lib/activities";
import { db } from "@/lib/db";
import {
  dealStages,
  deals,
  services,
  users,
  type LeadMeta,
} from "@/lib/db/schema";
import type { LeadCaptureSettings } from "@/lib/leads/settings";
import { notifyUsersSafe } from "@/lib/notifications";
import type { LeadInput } from "@/lib/validations/lead";

export type IngestResult = { dealId: string; duplicate: boolean };

function clean(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

/** Só dígitos, sem DDI 55 — para comparar telefones. */
function phoneKey(phone: string | undefined): string | null {
  let digits = phone?.replace(/\D/g, "") ?? "";
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  return digits.length >= 10 ? digits : null;
}

/** (54) 99999-0000 a partir de dígitos brasileiros. */
function formatPhone(phone: string | undefined): string | null {
  const key = phoneKey(phone);
  if (!key) return clean(phone)?.slice(0, 20) ?? null;
  return key.length === 11
    ? `(${key.slice(0, 2)}) ${key.slice(2, 7)}-${key.slice(7)}`
    : `(${key.slice(0, 2)}) ${key.slice(2, 6)}-${key.slice(6)}`;
}

async function recipients(ownerId: string | null): Promise<string[]> {
  if (ownerId) return [ownerId];
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "super_admin"), eq(users.status, "active")));
  return rows.map((r) => r.id);
}

/**
 * Registra um lead vindo do site. Se já existe oportunidade aberta com o
 * mesmo e-mail ou telefone, anexa a nova mensagem ao histórico em vez de
 * duplicar. Sempre avisa a equipe.
 */
export async function ingestLead(
  input: LeadInput,
  settings: LeadCaptureSettings,
  channel: LeadMeta["channel"],
): Promise<IngestResult> {
  const email = clean(input.email)?.toLowerCase() ?? null;
  const phone = formatPhone(input.phone);
  const digits = phoneKey(input.phone);
  const message = clean(input.message);
  const meta: LeadMeta = {
    utmSource: clean(input.utmSource),
    utmMedium: clean(input.utmMedium),
    utmCampaign: clean(input.utmCampaign),
    utmTerm: clean(input.utmTerm),
    utmContent: clean(input.utmContent),
    page: clean(input.page),
    referrer: clean(input.referrer),
    channel,
  };

  const [configuredStage] = settings.stageId ? await db
    .select({ id: dealStages.id, name: dealStages.name, pipelineId: dealStages.pipelineId })
    .from(dealStages).where(and(eq(dealStages.id, settings.stageId), eq(dealStages.active, true), eq(dealStages.isFinal, false)))
    .limit(1) : [];
  const [initialStage] = configuredStage ? [] : await db
    .select({ id: dealStages.id, name: dealStages.name, pipelineId: dealStages.pipelineId })
    .from(dealStages).where(and(eq(dealStages.pipelineId, DEFAULT_PIPELINE_ID), eq(dealStages.active, true), eq(dealStages.isFinal, false)))
    .orderBy(asc(dealStages.position), asc(dealStages.id)).limit(1);
  const stage = configuredStage ?? initialStage;
  const pipelineId = stage?.pipelineId ?? DEFAULT_PIPELINE_ID;

  // ─── Já existe oportunidade aberta deste contato? ───
  const matchConditions = [
    ...(email ? [eq(deals.contactEmail, email)] : []),
    ...(digits
      ? [sql`regexp_replace(${deals.contactPhone}, '\\D', '', 'g') = ${digits}`]
      : []),
  ];
  const [existing] = matchConditions.length
    ? await db
        .select({
          id: deals.id,
          title: deals.title,
          ownerId: deals.ownerId,
          companyId: deals.companyId,
        })
        .from(deals)
        .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
        .where(
          and(
            eq(deals.pipelineId, pipelineId),
            or(...matchConditions),
            or(isNull(deals.stageId), eq(dealStages.isFinal, false)),
          ),
        )
        .orderBy(asc(deals.createdAt))
        .limit(1)
    : [];

  if (existing) {
    await db
      .update(deals)
      .set({
        // Lead voltou a chamar: retorno imediato
        nextContactAt: new Date(),
        followUpRemindedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(deals.id, existing.id));
    await logActivity({
      actorId: null,
      companyId: existing.companyId,
      entityType: "deal",
      entityId: existing.id,
      action: "deal.lead_again",
      metadata: {
        name: input.name,
        ...(message ? { text: message } : {}),
        ...(input.service ? { service: input.service } : {}),
      },
    });
    await notifyUsersSafe(await recipients(existing.ownerId ?? settings.ownerId), {
      type: "deal.lead_again",
      title: `${input.name} entrou em contato de novo`,
      body: message
        ? `Nova mensagem pelo site sobre "${existing.title}": ${message}`
        : `Novo envio pelo formulário do site sobre "${existing.title}".`,
      href: `/admin/vendas/${existing.id}`,
      rows: [
        { label: "Contato", value: input.name },
        ...(email ? [{ label: "E-mail", value: email }] : []),
        ...(phone ? [{ label: "Telefone", value: phone }] : []),
      ],
      cta: { label: "Abrir oportunidade", url: `/admin/vendas/${existing.id}` },
    });
    return { dealId: existing.id, duplicate: true };
  }

  // ─── Nova oportunidade ───
  // Serviço citado no formulário → vínculo com o catálogo (nome exato)
  const serviceName = clean(input.service);
  const [service] = serviceName
    ? await db
        .select({ id: services.id, defaultValueCents: services.defaultValueCents })
        .from(services)
        .where(
          and(
            eq(services.active, true),
            sql`lower(${services.name}) = lower(${serviceName})`,
          ),
        )
        .limit(1)
    : [];

  const [min] = stage
    ? await db
        .select({ value: sql<number>`coalesce(min(${deals.position}), 0)` })
        .from(deals)
        .where(eq(deals.stageId, stage.id))
    : [{ value: 0 }];

  const company = clean(input.company);
  const title = `${serviceName ?? "Contato pelo site"} — ${company ?? input.name}`.slice(0, 220);

  const [created] = await db
    .insert(deals)
    .values({
      title,
      contactName: input.name,
      contactEmail: email,
      contactPhone: phone,
      contactCompany: company ?? null,
      pipelineId,
      stageId: stage?.id ?? null,
      source: "site",
      serviceId: service?.id ?? null,
      valueCents: service?.defaultValueCents ?? 0,
      ownerId: settings.ownerId,
      notes: message ?? null,
      leadMeta: meta,
      // Lead novo: falar com ele hoje
      nextContactAt: new Date(),
      position: min.value - 1,
    })
    .returning({ id: deals.id });

  await logActivity({
    actorId: null,
    entityType: "deal",
    entityId: created.id,
    action: "deal.lead_captured",
    metadata: {
      name: input.name,
      stage: stage?.name ?? "Sem etapa",
      ...(meta.utmSource ? { utm: [meta.utmSource, meta.utmCampaign].filter(Boolean).join(" / ") } : {}),
    },
  });

  await notifyUsersSafe(await recipients(settings.ownerId), {
    type: "deal.lead_captured",
    title: `Novo lead pelo site: ${input.name}`,
    body: message ?? `${input.name} preencheu o formulário do site.`,
    href: `/admin/vendas/${created.id}`,
    rows: [
      { label: "Nome", value: input.name },
      ...(company ? [{ label: "Empresa", value: company }] : []),
      ...(email ? [{ label: "E-mail", value: email }] : []),
      ...(phone ? [{ label: "Telefone", value: phone }] : []),
      ...(serviceName ? [{ label: "Interesse", value: serviceName }] : []),
      ...(meta.utmSource
        ? [{ label: "Campanha", value: [meta.utmSource, meta.utmMedium, meta.utmCampaign].filter(Boolean).join(" / ") }]
        : []),
    ],
    cta: { label: "Abrir oportunidade", url: `/admin/vendas/${created.id}` },
  });

  return { dealId: created.id, duplicate: false };
}

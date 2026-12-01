import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import { ArrowLeft, Mail, MessageCircle, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActivityTimeline } from "@/components/activities/activity-timeline";
import { StatusColorChip } from "@/components/chips";
import {
  DealHeaderActions,
  DealContactForm,
  DealStageTrack,
} from "@/components/deals/deal-detail-actions";
import { DealTagPicker } from "@/components/deals/deal-tag-picker";
import { LeadScoreDetail } from "@/components/deals/lead-score";
import { linkedAccount } from "@/lib/meetings/google-account";
import { MeetingList } from "@/components/meetings/meeting-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { companyPageScope, requireUser } from "@/lib/access/permissions";
import { whatsappHref } from "@/lib/format";
import { listContactOptions } from "@/lib/queries/contacts";
import {
  getDeal,
  listDealActivities,
  listDealCompanyOptions,
  listDealServiceOptions,
  listDealStages,
  listDealPipelines,
} from "@/lib/queries/deals";
import { listDealMeetings } from "@/lib/queries/meetings";
import { listTags } from "@/lib/queries/tags";
import { listTeamSelectOptions } from "@/lib/queries/team";
import type { LeadMeta } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils/format";
import { dealSourceLabels } from "@/lib/validations/deal";

export const metadata: Metadata = { title: "Oportunidade" };

function Info({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

export default async function DealDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "vendas");

  const { id } = await params;
  const deal = await getDeal(user, id);
  if (!deal) notFound();

  const canClients = hasTeamModule(user, "clientes");
  const canContacts = hasTeamModule(user, "contatos");
  const canAgenda = hasTeamModule(user, "agenda");
  const [activities, allStages, pipelines, owners, companies, services, meetings, contacts, tags] = await Promise.all([
    listDealActivities(user, id),
    listDealStages(),
    listDealPipelines(),
    listTeamSelectOptions(user),
    listDealCompanyOptions(user),
    listDealServiceOptions(),
    canAgenda ? listDealMeetings(user, id) : [],
    canContacts ? listContactOptions(user) : [],
    listTags(),
  ]);

  const clientPageIds = await companyPageScope(user);
  const canOpenCompany = deal.companyId !== null && (clientPageIds === null || clientPageIds.includes(deal.companyId));
  const canQuoteCompany = deal.companyId ? companies.some(c => c.id === deal.companyId) : canClients && canContacts;
  const googleAccount = canAgenda ? await linkedAccount(user.id) : null;
  const wa = whatsappHref(deal.contactPhone);
  const org = deal.companyName ?? deal.contactCompany;
  const followUpOverdue =
    !!deal.nextContactAt &&
    !deal.stage?.isFinal &&
    new Date(deal.nextContactAt) < new Date();

  const pipeline = pipelines.find(item => item.id === deal.pipelineId)!;
  const stages = allStages.filter(stage => stage.pipelineId === deal.pipelineId);
  const editingStages = deal.stage && !allStages.some(stage => stage.id === deal.stage?.id)
    ? [...allStages, deal.stage] : allStages;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-3">
        <Link
          href={`/admin/vendas?funil=${deal.pipelineId}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para vendas
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="page-title">{deal.title}</h1>
              {deal.stage && (
                <StatusColorChip name={deal.stage.name} color={deal.stage.color} />
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {deal.contactName}
              {org && ` · ${org}`} ·{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {formatCurrency(deal.valueCents)}
                {deal.recurring && "/mês"}
              </span>
            </p>
            <DealTagPicker dealId={deal.id} value={deal.tags} allTags={tags} />
          </div>
          <DealHeaderActions
            deal={deal}
            options={{ pipeline, pipelines, editingStages, stages, owners, companies, services, contacts, tags }}
            currentUserId={user.id}
            canOpenCompany={canOpenCompany}
            canConvert={canClients && canContacts}
            canQuotes={hasTeamModule(user, "orcamentos") && canQuoteCompany}
            canDelete={user.role === "super_admin" || deal.createdById === user.id}
          />
        </div>
      </div>

      <Card>
        <CardContent className="py-5">
          <DealStageTrack deal={deal} stages={stages} />
          {deal.stage?.isFinal && !deal.stage.isWon && deal.lostReason && (
            <p className="mt-4 rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Motivo da perda:</span>{" "}
              {deal.lostReason}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Histórico</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <DealContactForm dealId={deal.id} />
              <ActivityTimeline activities={activities} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {deal.score && (
            <Card>
              <CardHeader>
                <CardTitle>Pontuação do lead</CardTitle>
              </CardHeader>
              <CardContent>
                <LeadScoreDetail score={deal.score} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Contato</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="font-medium">{deal.contactName}</p>
                {(deal.contactPosition || org) && (
                  <p className="text-sm text-muted-foreground">
                    {[deal.contactPosition, org].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {wa && (
                  <Button
                    size="sm"
                    variant="outline"
                    render={<a href={wa} target="_blank" rel="noreferrer" />}
                  >
                    <MessageCircle />
                    WhatsApp
                  </Button>
                )}
                {deal.contactPhone && (
                  <Button
                    size="sm"
                    variant="outline"
                    render={<a href={`tel:${deal.contactPhone.replace(/\D/g, "")}`} />}
                  >
                    <Phone />
                    Ligar
                  </Button>
                )}
                {deal.contactEmail && (
                  <Button
                    size="sm"
                    variant="outline"
                    render={<a href={`mailto:${deal.contactEmail}`} />}
                  >
                    <Mail />
                    E-mail
                  </Button>
                )}
              </div>
              <dl className="divide-y divide-border/60">
                <Info label="Telefone">{deal.contactPhone ?? "—"}</Info>
                <Info label="E-mail">
                  <span className="break-all">{deal.contactEmail ?? "—"}</span>
                </Info>
                <Info label="Cliente">
                  {deal.companyId && !canClients ? deal.companyName : deal.companyId ? (
                    <Link
                      href={`/admin/clientes/${deal.companyId}`}
                      className="hover:text-primary"
                    >
                      {deal.companyName}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">Ainda não</span>
                  )}
                </Info>
                {canContacts && canClients && (<Info label="Contatos do cliente">
                  {deal.companyId ? (
                    <Link
                      href={`/admin/clientes/${deal.companyId}?tab=contatos`}
                      className="hover:text-primary"
                    >
                      Ver todos
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">Ainda não</span>
                  )}
                </Info>)}
              </dl>
            </CardContent>
          </Card>

          {canAgenda && (<Card>
            <CardHeader>
              <CardTitle>Reuniões</CardTitle>
            </CardHeader>
            <CardContent>
              <MeetingList
                meetings={meetings}
                googleConnected={!!googleAccount} superAdmin={user.role === "super_admin"}
                dealId={deal.id}
                dealTitle={deal.title}
                guestEmail={deal.contactEmail}
                owners={owners}
                currentUserId={user.id}
              />
            </CardContent>
          </Card>)}

          <Card>
            <CardHeader>
              <CardTitle>Negociação</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y divide-border/60">
                <Info label="Último contato">
                  {deal.lastContactAt ? formatDateTime(deal.lastContactAt) : "Nenhum registrado"}
                </Info>
                <Info label="Próximo contato">
                  <span className={cn(followUpOverdue && "font-medium text-red-700 dark:text-red-300")}>
                    {deal.nextContactAt ? formatDateTime(deal.nextContactAt) : "—"}
                  </span>
                </Info>
                {deal.stage && !deal.stage.isFinal && (
                  <Info label="Chance de fechar">
                    {deal.stage.probability}%
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      ponderado{" "}
                      {formatCurrency(
                        Math.round((deal.valueCents * deal.stage.probability) / 100),
                      )}
                    </span>
                  </Info>
                )}
                <Info label="Previsão de fechamento">
                  {deal.expectedCloseDate ? formatDate(deal.expectedCloseDate) : "—"}
                </Info>
                <Info label="Origem">
                  {dealSourceLabels[deal.source]}
                  {deal.leadMeta && <LeadOrigin meta={deal.leadMeta} />}
                </Info>
                <Info label="Serviço">{deal.serviceName ?? "—"}</Info>
                <Info label="Responsável">{deal.ownerName ?? "—"}</Info>
                <Info label="Criada em">
                  {formatDate(deal.createdAt)}
                  {deal.createdByName ? (
                    <span className="block text-xs text-muted-foreground">
                      por {deal.createdByName}
                    </span>
                  ) : deal.leadMeta ? (
                    <span className="block text-xs text-muted-foreground">
                      pelo formulário do site
                    </span>
                  ) : null}
                </Info>
                {deal.closedAt && (
                  <Info label="Encerrada em">{formatDate(deal.closedAt)}</Info>
                )}
              </dl>
              {deal.notes && (
                <p className="mt-4 whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                  {deal.notes}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

/** Campanha (UTM) e página de onde veio o lead do site. */
function LeadOrigin({ meta }: { meta: LeadMeta }) {
  const campaign = [meta.utmSource, meta.utmMedium, meta.utmCampaign]
    .filter(Boolean)
    .join(" / ");
  const extra = [meta.utmTerm, meta.utmContent].filter(Boolean).join(" · ");
  let page: string | null = null;
  if (meta.page) {
    try {
      const url = new URL(meta.page);
      page = `${url.hostname}${url.pathname === "/" ? "" : url.pathname}`;
    } catch {
      page = meta.page;
    }
  }
  return (
    <span className="mt-0.5 block space-y-0.5 text-xs text-muted-foreground">
      {campaign && <span className="block">Campanha: {campaign}</span>}
      {extra && <span className="block">{extra}</span>}
      {page && <span className="block break-all">Página: {page}</span>}
      {meta.referrer && !campaign && (
        <span className="block break-all">Veio de: {meta.referrer}</span>
      )}
    </span>
  );
}

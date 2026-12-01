import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Building2, FolderKanban, LifeBuoy, Plug, Target, Wallet, Workflow } from "lucide-react";

import { AutomationSettingsCard } from "@/components/settings/automation-settings-card";
import { AutomationHistory } from "@/components/settings/automation-history";
import { getAutomationSettings } from "@/lib/automations/settings";
import { listAutomationRuns } from "@/lib/automations/history";
import { PageHeader } from "@/components/page-header";
import { AsaasSettingsForm } from "@/components/settings/asaas-settings-form";
import { BrandSettingsForm } from "@/components/settings/brand-settings-form";
import { ChargeReminderSettingsCard } from "@/components/settings/charge-reminder-settings";
import { EmailSettingsForm } from "@/components/settings/email-settings-form";
import { ExpenseCategoryManager } from "@/components/settings/expense-category-manager";
import { IssuerSettingsForm } from "@/components/settings/issuer-settings-form";
import { LeadCaptureSettingsCard } from "@/components/settings/lead-capture-settings";
import { StatusManager } from "@/components/settings/status-manager";
import { DealPipelineManager } from "@/components/settings/deal-pipeline-manager";
import { listDealPipelines } from "@/lib/queries/deals";
import { DemandCloseSettings } from "@/components/support/demand-close-settings";
import { getAutoCloseDays } from "@/lib/queries/demand-automation";
import { ReplyTemplateManager } from "@/components/settings/reply-template-manager";
import { SettingsTabs, type SettingsTab } from "@/components/settings/settings-tabs";
import { TagManager } from "@/components/settings/tag-manager";
import { TemplateManager } from "@/components/settings/template-manager";
import { requireUser } from "@/lib/access/permissions";
import { getMaskedAsaasSettings } from "@/lib/asaas/settings";
import { getBranding } from "@/lib/brand/settings";
import { getMaskedEmailSettings } from "@/lib/email/settings";
import { getIssuer } from "@/lib/issuer";
import { getChargeReminderSettings } from "@/lib/finance/reminder-settings";
import { getLeadCaptureSettings } from "@/lib/leads/settings";
import { listExpenseCategories } from "@/lib/queries/expenses";
import { listReplyTemplates } from "@/lib/queries/support";
import { listTagsWithUsage } from "@/lib/queries/tags";
import { listTeamSelectOptions } from "@/lib/queries/team";
import {
  listDealStagesWithUsage,
  listProjectStatusesWithUsage,
  listTaskStatusesWithUsage,
} from "@/lib/queries/settings";
import { listProjectTemplates } from "@/lib/queries/templates";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string | string[] }>;
}) {
  const { aba } = await searchParams;
  const user = await requireUser();
  if (user.role !== "super_admin") redirect("/admin/dashboard");

  const [projectStatuses, taskStatuses, emailSettings, asaasSettings, issuer, brand, templates, dealStages, dealPipelines, leadCapture, owners, tags, reminderSettings, expenseCategories, replyTemplates, closeDays] =
    await Promise.all([
      listProjectStatusesWithUsage(user),
      listTaskStatusesWithUsage(user),
      getMaskedEmailSettings(),
      getMaskedAsaasSettings(),
      getIssuer(),
      getBranding(),
      listProjectTemplates(user),
      listDealStagesWithUsage(user),
      listDealPipelines(),
      getLeadCaptureSettings(),
      listTeamSelectOptions(user),
      listTagsWithUsage(),
      getChargeReminderSettings(),
      listExpenseCategories(),
      listReplyTemplates(),
      getAutoCloseDays(),
    ]);

  const [automations, runs] = await Promise.all([getAutomationSettings(), listAutomationRuns(user)]);

  // URL pública usada nos códigos de integração do site
  const h = await headers();
  const appUrl =
    emailSettings?.appUrl ||
    `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;

  const stageOptions = dealStages
    .filter((s) => s.active && !s.isFinal)
    .map((stage) => ({ id: stage.id, name: `${dealPipelines.find(pipeline => pipeline.id === stage.pipelineId)?.name ?? "Funil"} · ${stage.name}` }));

  const tabs: SettingsTab[] = [
    {
      value: "geral",
      label: "Geral",
      icon: <Building2 />,
      description:
        "Identidade visual do CRM e do portal do cliente, e os dados da sua empresa usados em orçamentos e cobranças.",
      content: (
        <>
          <BrandSettingsForm brand={brand} />
          <IssuerSettingsForm issuer={issuer} />
        </>
      ),
    },
    {
      value: "vendas",
      label: "Vendas",
      icon: <Target />,
      description:
        "Etapas do funil com a chance de fechar em cada uma, etiquetas e a entrada automática de leads pelo formulário do seu site.",
      content: (
        <>
          <DealPipelineManager pipelines={dealPipelines} stages={dealStages} />
          <TagManager tags={tags} />
          <LeadCaptureSettingsCard
            settings={leadCapture}
            appUrl={appUrl.replace(/\/$/, "")}
            stages={stageOptions}
            owners={owners}
          />
        </>
      ),
    },
    {
      value: "projetos",
      label: "Projetos e tarefas",
      icon: <FolderKanban />,
      description:
        "Status de projetos e tarefas (os marcados como “encerra o item” concluem o projeto ou a tarefa) e modelos para criar projetos mais rápido.",
      content: (
        <>
          <StatusManager projectStatuses={projectStatuses} taskStatuses={taskStatuses} />
          <TemplateManager templates={templates} />
        </>
      ),
    },
    {
      value: "financeiro",
      label: "Financeiro",
      icon: <Wallet />,
      description:
        "Lembretes automáticos de cobrança para o cliente e categorias das despesas.",
      content: (
        <>
          <ChargeReminderSettingsCard settings={reminderSettings} />
          <ExpenseCategoryManager tags={expenseCategories} />
        </>
      ),
    },
    {
      value: "suporte",
      label: "Suporte",
      icon: <LifeBuoy />,
      description:
        "Respostas prontas para a conversa das demandas. Os artigos de ajuda ficam em Base de conhecimento.",
      content: <><DemandCloseSettings days={closeDays} /><ReplyTemplateManager templates={replyTemplates} /></>,
    },
    {
      value: "automacoes",
      label: "Automações",
      icon: <Workflow />,
      description: "Ajuste os prazos e consulte as últimas execuções das rotinas.",
      content: <><AutomationSettingsCard settings={automations} /><AutomationHistory runs={runs} /></>,
    },
    {
      value: "integracoes",
      label: "Integrações",
      icon: <Plug />,
      description:
        "Envio de e-mails (notificações, convites de reunião) e cobranças pelo Asaas.",
      content: (
        <>
          <EmailSettingsForm appName={brand.appName} settings={emailSettings} />
          <AsaasSettingsForm settings={asaasSettings} appUrl={emailSettings?.appUrl} />
        </>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações"
      />

      <SettingsTabs tabs={tabs} initial={typeof aba === "string" ? aba : "geral"} />
    </div>
  );
}

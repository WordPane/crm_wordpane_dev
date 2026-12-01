import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AsaasSettingsForm } from "@/components/settings/asaas-settings-form";
import { BrandSettingsForm } from "@/components/settings/brand-settings-form";
import { EmailSettingsForm } from "@/components/settings/email-settings-form";
import { IssuerSettingsForm } from "@/components/settings/issuer-settings-form";
import { LeadCaptureSettingsCard } from "@/components/settings/lead-capture-settings";
import {
  DEAL_STAGE_LIST,
  StatusList,
  StatusManager,
} from "@/components/settings/status-manager";
import { TemplateManager } from "@/components/settings/template-manager";
import { requireUser } from "@/lib/access/permissions";
import { getMaskedAsaasSettings } from "@/lib/asaas/settings";
import { getBranding } from "@/lib/brand/settings";
import { getMaskedEmailSettings } from "@/lib/email/settings";
import { getIssuer } from "@/lib/issuer";
import { getLeadCaptureSettings } from "@/lib/leads/settings";
import { listTeamSelectOptions } from "@/lib/queries/team";
import {
  listDealStagesWithUsage,
  listProjectStatusesWithUsage,
  listTaskStatusesWithUsage,
} from "@/lib/queries/settings";
import { listProjectTemplates } from "@/lib/queries/templates";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const user = await requireUser();
  if (user.role !== "super_admin") redirect("/admin/dashboard");

  const [projectStatuses, taskStatuses, emailSettings, asaasSettings, issuer, brand, templates, dealStages, leadCapture, owners] =
    await Promise.all([
      listProjectStatusesWithUsage(user),
      listTaskStatusesWithUsage(user),
      getMaskedEmailSettings(),
      getMaskedAsaasSettings(),
      getIssuer(),
      getBranding(),
      listProjectTemplates(user),
      listDealStagesWithUsage(user),
      getLeadCaptureSettings(),
      listTeamSelectOptions(user),
    ]);

  // URL pública usada nos códigos de integração do site
  const h = await headers();
  const appUrl =
    emailSettings?.appUrl ||
    `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Configurações</h1>
        <p className="text-sm text-muted-foreground">
          Marca, envio de e-mails, cobranças, dados do emissor e status
          configuráveis de projetos e tarefas. Status marcados como
          &ldquo;encerra o item&rdquo; concluem projetos e tarefas.
        </p>
      </div>

      <BrandSettingsForm brand={brand} />

      <IssuerSettingsForm issuer={issuer} />

      <EmailSettingsForm appName={brand.appName} settings={emailSettings} />

      <AsaasSettingsForm
        settings={asaasSettings}
        appUrl={emailSettings?.appUrl}
      />

      <StatusManager
        projectStatuses={projectStatuses}
        taskStatuses={taskStatuses}
      />

      <StatusList config={DEAL_STAGE_LIST} statuses={dealStages} />

      <LeadCaptureSettingsCard
        settings={leadCapture}
        appUrl={appUrl.replace(/\/$/, "")}
        stages={dealStages
          .filter((s) => s.active && !s.isFinal)
          .map((s) => ({ id: s.id, name: s.name }))}
        owners={owners}
      />

      <TemplateManager templates={templates} />
    </div>
  );
}

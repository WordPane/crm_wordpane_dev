import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import { CalendarClock, Percent, Trophy, Wallet } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { DealBoard } from "@/components/deals/deal-board";
import { DealForecast } from "@/components/deals/deal-forecast";
import { StatCard, StatGrid, type StatCardProps } from "@/components/stat-card";
import { requireUser } from "@/lib/access/permissions";
import { listContactOptions } from "@/lib/queries/contacts";
import {
  getDealForecast,
  getDealSummary,
  listDealCompanyOptions,
  listDeals,
  listDealServiceOptions,
  listDealStages,
} from "@/lib/queries/deals";
import { listTags } from "@/lib/queries/tags";
import { listTeamSelectOptions } from "@/lib/queries/team";
import { formatCurrency } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Vendas" };

export default async function SalesPage() {
  const user = await requireUser();
  assertModulePage(user, "vendas");

  const [deals, stages, summary, owners, companies, services, contacts, tags, forecast] =
    await Promise.all([
      listDeals(user),
      listDealStages(),
      getDealSummary(user),
      listTeamSelectOptions(user),
      listDealCompanyOptions(user),
      listDealServiceOptions(),
      hasTeamModule(user, "contatos") ? listContactOptions(user) : [],
      listTags(),
      getDealForecast(user),
    ]);

  const cards: StatCardProps[] = [
    {
      label: "Em negociação",
      value: formatCurrency(summary.openValueCents),
      hint: `${summary.openCount} ${summary.openCount === 1 ? "aberta" : "abertas"} · ponderado ${formatCurrency(summary.weightedValueCents)}`,
      icon: Wallet,
    },
    {
      label: "Ganho no mês",
      value: formatCurrency(summary.wonMonthValueCents),
      hint: `${summary.wonMonthCount} ${summary.wonMonthCount === 1 ? "venda fechada" : "vendas fechadas"}`,
      icon: Trophy,
      positive: summary.wonMonthCount > 0,
    },
    {
      label: "Taxa de conversão",
      value:
        summary.conversionRate === null
          ? "—"
          : `${Math.round(summary.conversionRate * 100)}%`,
      hint: "ganhas ÷ encerradas (90 dias)",
      icon: Percent,
    },
    {
      label: "Retornos atrasados",
      value: String(summary.overdueFollowUps),
      hint:
        summary.overdueFollowUps > 0
          ? "contatos que passaram da data"
          : "nenhum contato pendente",
      icon: CalendarClock,
      alert: summary.overdueFollowUps > 0,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendas"
        description="Arraste as oportunidades entre as etapas do funil."
      />

      <StatGrid>
        {cards.map((card) => (
          <StatCard key={card.label} {...card} />
        ))}
      </StatGrid>

      <DealForecast buckets={forecast} />

      <DealBoard
        deals={deals}
        options={{ stages, owners, companies, services, contacts, tags }}
        currentUserId={user.id}
      />
    </div>
  );
}

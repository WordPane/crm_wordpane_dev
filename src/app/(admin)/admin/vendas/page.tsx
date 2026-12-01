import { CalendarClock, Percent, Trophy, Wallet } from "lucide-react";
import type { Metadata } from "next";

import { DealBoard } from "@/components/deals/deal-board";
import { StatCard, StatGrid, type StatCardProps } from "@/components/stat-card";
import { requireTeam, requireUser } from "@/lib/access/permissions";
import {
  getDealSummary,
  listDealCompanyOptions,
  listDeals,
  listDealServiceOptions,
  listDealStages,
} from "@/lib/queries/deals";
import { listTeamSelectOptions } from "@/lib/queries/team";
import { formatCurrency } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Vendas" };

export default async function SalesPage() {
  const user = await requireUser();
  requireTeam(user);

  const [deals, stages, summary, owners, companies, services] =
    await Promise.all([
      listDeals(user),
      listDealStages(),
      getDealSummary(user),
      listTeamSelectOptions(user),
      listDealCompanyOptions(user),
      listDealServiceOptions(),
    ]);

  const cards: StatCardProps[] = [
    {
      label: "Em negociação",
      value: formatCurrency(summary.openValueCents),
      hint: `${summary.openCount} ${summary.openCount === 1 ? "oportunidade aberta" : "oportunidades abertas"}`,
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
      <div>
        <h1 className="text-2xl font-extrabold">Vendas</h1>
        <p className="text-sm text-muted-foreground">
          Funil de oportunidades: arraste os cartões entre as etapas e não
          perca nenhum retorno.
        </p>
      </div>

      <StatGrid>
        {cards.map((card) => (
          <StatCard key={card.label} {...card} />
        ))}
      </StatGrid>

      <DealBoard
        deals={deals}
        options={{ stages, owners, companies, services }}
        currentUserId={user.id}
      />
    </div>
  );
}

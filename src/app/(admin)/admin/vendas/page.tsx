import { CalendarClock, Percent, Trophy, Wallet } from "lucide-react";
import type { Metadata } from "next";

import { DealBoard } from "@/components/deals/deal-board";
import { Card, CardContent } from "@/components/ui/card";
import { requireTeam, requireUser } from "@/lib/access/permissions";
import {
  getDealSummary,
  listDealCompanyOptions,
  listDeals,
  listDealServiceOptions,
  listDealStages,
} from "@/lib/queries/deals";
import { listTeamSelectOptions } from "@/lib/queries/team";
import { cn } from "@/lib/utils";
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

  const cards = [
    {
      label: "Em negociação",
      value: formatCurrency(summary.openValueCents),
      hint: `${summary.openCount} ${summary.openCount === 1 ? "oportunidade aberta" : "oportunidades abertas"}`,
      icon: Wallet,
      alert: false,
    },
    {
      label: "Ganho no mês",
      value: formatCurrency(summary.wonMonthValueCents),
      hint: `${summary.wonMonthCount} ${summary.wonMonthCount === 1 ? "venda fechada" : "vendas fechadas"}`,
      icon: Trophy,
      alert: false,
    },
    {
      label: "Taxa de conversão",
      value:
        summary.conversionRate === null
          ? "—"
          : `${Math.round(summary.conversionRate * 100)}%`,
      hint: "ganhas ÷ encerradas, últimos 90 dias",
      icon: Percent,
      alert: false,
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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.label}>
            <CardContent className="flex items-center gap-4 py-5">
              <span
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-xl ring-1",
                  card.alert
                    ? "bg-[rgba(255,107,107,0.1)] text-[#ff6b6b] ring-[rgba(255,107,107,0.3)]"
                    : "bg-primary/10 text-primary ring-primary/25",
                )}
              >
                <card.icon className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs text-muted-foreground">
                  {card.label}
                </p>
                <p
                  className={cn(
                    "truncate text-2xl font-extrabold tabular-nums",
                    card.alert && "text-[#ff6b6b]",
                  )}
                >
                  {card.value}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {card.hint}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <DealBoard
        deals={deals}
        options={{ stages, owners, companies, services }}
        currentUserId={user.id}
      />
    </div>
  );
}

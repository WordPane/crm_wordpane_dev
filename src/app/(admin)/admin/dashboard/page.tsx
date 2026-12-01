import { hasTeamModule } from "@/lib/access/team-modules";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarCheck2,
  Headset,
  Plus,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { PersonalActions, type DashboardAction } from "@/components/dashboard/personal-actions";
import { listMyPersonalActions, countMyMeetingsWithoutActions } from "@/lib/queries/personal-actions";
import { getPendingBillableMinutes } from "@/lib/queries/billable-hours";
import { listMyLowMaintenanceBalances } from "@/lib/queries/maintenance-alerts";
import { listMyPendingClientRequests } from "@/lib/queries/milestone-requests";
import { formatMinutes } from "@/lib/validations/time";
import { countMyOverdueQuoteFollowups } from "@/lib/queries/quote-followups";
import { DashboardPriorities } from "@/components/dashboard/priorities";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import { SalesToday } from "@/components/dashboard/sales-today";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requireTeam, requireUser } from "@/lib/access/permissions";
import { getAdminDashboard } from "@/lib/queries/dashboard";
import { getOpenDealSummary } from "@/lib/queries/deals";
import { getSalesToday } from "@/lib/queries/meetings";
import { cn } from "@/lib/utils";
import { businessToday, formatCurrency, formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Visão geral" };

function Metric({
  label,
  value,
  hint,
  icon: Icon,
  href,
  accent,
}: {
  label: string;
  value: string | number;
  hint: string;
  icon: LucideIcon;
  href: string;
  accent: string;
}) {
  return (
    <Link
      href={href}
      className="group flex min-w-0 flex-col rounded-xl border border-border bg-card px-4 py-4 shadow-xs transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-5"
    >
      <span className="flex items-center justify-between gap-2">
        <span className={cn("grid size-8 place-items-center rounded-lg", accent)}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <ArrowUpRight
          aria-hidden="true"
          className="size-3.5 text-muted-foreground transition-colors group-hover:text-primary"
        />
      </span>
      <span className="mt-3 text-xs font-semibold text-muted-foreground">{label}</span>
      <strong className="mt-1 text-[clamp(1.25rem,2.15vw,1.875rem)] leading-tight tracking-tight wrap-anywhere tabular-nums">
        {value}
      </strong>
      <span className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{hint}</span>
    </Link>
  );
}

export default async function AdminDashboardPage() {
  const user = await requireUser();
  requireTeam(user);
  const showSales = hasTeamModule(user, "vendas");
  const showAgenda = hasTeamModule(user, "agenda");
  const showTasks = hasTeamModule(user, "tarefas");
  const showDemands = hasTeamModule(user, "demandas");
  const showQuotes = hasTeamModule(user, "orcamentos");
  const showProjects = hasTeamModule(user, "projetos");
  const showFinance = hasTeamModule(user, "financeiro");
  const [dashboard, sales, schedule, myActions, withoutActions, overdueQuotes, requests, balances, minutes] = await Promise.all([
    getAdminDashboard(user),
    showSales ? getOpenDealSummary(user) : null,
    showAgenda ? getSalesToday(user) : [],
    listMyPersonalActions(user, { to: businessToday() }),
    showAgenda ? countMyMeetingsWithoutActions(user) : null,
    showQuotes ? countMyOverdueQuoteFollowups(user) : null,
    showProjects ? listMyPendingClientRequests(user) : [],
    showFinance && hasTeamModule(user, "clientes") ? listMyLowMaintenanceBalances(user) : [],
    showFinance ? getPendingBillableMinutes(user) : 0,
  ]);
  const items: DashboardAction[] = [
    ...myActions.map(item => ({
      ...item, id: item.kind + item.id, actionLabel: item.kind === "quote-followup" ? "Registrar retorno" : "Ver ação",
    })),
    ...requests.map(item => ({ ...item, id: "solicitacao-" + item.id })),
    ...balances.map(item => ({
      id: "saldo-" + item.planId + item.kind, title: item.title, context: item.companyName,
      dueDate: null, href: item.href, actionLabel: "Ver plano",
    })),
  ];
  items.sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.title.localeCompare(b.title, "pt-BR"));
  if (minutes > 0) items.push({
    id: "horas-faturaveis", title: "Horas a faturar", context: formatMinutes(minutes) + " em lançamentos finalizados",
    dueDate: null, href: "/admin/financeiro/horas", actionLabel: "Conferir horas",
  });
  const { finance } = dashboard;
  const date = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "full",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Visão geral"
        description={date.charAt(0).toUpperCase() + date.slice(1)}
        actions={showQuotes && (
          <Button render={<Link href="/admin/orcamentos/novo" />}>
            <Plus />
            Novo orçamento
          </Button>
        )}
      />
      <section
        aria-label="Indicadores operacionais"
        className={cn("grid grid-cols-2 gap-3", finance ? "xl:grid-cols-4" : "lg:grid-cols-3")}
      >
        {sales && (<Metric
          label="Em negociação"
          value={formatCurrency(sales.value)}
          hint={sales.count + (sales.count === 1 ? " oportunidade aberta" : " oportunidades abertas")}
          icon={BriefcaseBusiness}
          href="/admin/vendas"
          accent="bg-primary/10 text-primary"
        />)}
        {showDemands && (<Metric
          label="Demandas abertas"
          value={dashboard.openDemandCount}
          hint={dashboard.awaitingResponseCount + " sem primeira resposta"}
          icon={Headset}
          href="/admin/demandas?fila=abertas"
          accent="bg-sky-500/10 text-sky-700 dark:text-sky-300"
        />)}
        {showTasks && (<Metric
          label="Tarefas vencidas"
          value={dashboard.overdueTaskCount}
          hint={
            dashboard.overdueTaskCount && dashboard.taskQueue[0]
              ? "Desde " + formatDate(dashboard.taskQueue[0].dueDate)
              : "Prazos em dia"
          }
          icon={CalendarCheck2}
          href="/admin/tarefas?vencimento=vencidas"
          accent="bg-amber-500/10 text-amber-800 dark:text-amber-300"
        />)}
        {finance && (
          <Metric
            label="A receber"
            value={formatCurrency(finance.receivableCents)}
            hint={
              finance.receivableCount +
              (finance.receivableCount === 1 ? " cobrança em aberto" : " cobranças em aberto")
            }
            icon={Wallet}
            href="/admin/financeiro?carteira=abertas"
            accent="bg-violet-500/10 text-violet-700 dark:text-violet-300"
          />
        )}
      </section>

      {(showAgenda || showQuotes || showProjects || showFinance) && <PersonalActions items={items} meetingsWithoutActions={withoutActions} overdueQuotes={overdueQuotes} />}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {(showTasks || showDemands) && <DashboardPriorities demands={dashboard.demandQueue} tasks={dashboard.taskQueue} showTasks={showTasks} showDemands={showDemands} />}
        {showAgenda && <SalesToday items={schedule} />}
      </div>
      {!sales && !showQuotes && !showAgenda && !showTasks && !showDemands && !showProjects && !showFinance && (
        <p className="text-muted-foreground">Use o menu lateral para acessar as áreas liberadas para sua conta.</p>
      )}
      {finance && <RevenueChart finance={finance} />}
    </div>
  );
}

import { assertModulePage } from "@/lib/access/module-guard";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarClock, Download, Repeat, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { CashflowChart } from "@/components/finance/reports/cashflow-chart";
import { Button } from "@/components/ui/button";
import { StatCard, StatGrid } from "@/components/stat-card";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireUser } from "@/lib/access/permissions";
import { getFinanceReport } from "@/lib/queries/finance-report";
import { cn } from "@/lib/utils";
import { businessToday, formatCurrency } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Relatórios financeiros" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** "Janeiro de 2026". */
function monthName(key: string): string {
  const raw = format(parseISO(`${key}-01`), "MMMM 'de' yyyy", { locale: ptBR });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export default async function FinanceReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ ano?: string | string[] }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "financeiro");
  if (user.role !== "super_admin") notFound();

  const currentMonth = businessToday().slice(0, 7);
  const currentYear = Number(currentMonth.slice(0, 4));
  const anoParam = first((await searchParams).ano);
  const year = /^[1-9]\d{3}$/.test(anoParam) ? Number(anoParam) : null;
  const endMonth = year ? `${year}-12` : currentMonth;

  const report = await getFinanceReport(user, endMonth, 12);
  const { totals, receivable } = report;
  const margin =
    totals.receivedCents > 0
      ? Math.round((totals.resultCents / totals.receivedCents) * 100)
      : null;

  const periods = [
    { label: "Últimos 12 meses", href: "/admin/financeiro/relatorios", active: !year },
    ...[currentYear, currentYear - 1].map((y) => ({
      label: String(y),
      href: `/admin/financeiro/relatorios?ano=${y}`,
      active: year === y,
    })),
  ];
  const maxClient = Math.max(1, ...report.topClients.map((c) => c.cents));
  const maxCategory = Math.max(1, ...report.byCategory.map((c) => c.cents));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Relatórios financeiros"
        description="Recebido (pela data de pagamento) × despesas, a receber e receita recorrente."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(["csv", "pdf"] as const).map((format) => (
              <Button key={format} size="sm" variant="outline" render={<a href={`/api/financeiro/relatorio?mes=${endMonth}&formato=${format}`} download />}>
                <Download /> {format.toUpperCase()}
              </Button>
            ))}
            <nav aria-label="Período" className="flex flex-wrap items-center rounded-lg p-0.5 ring-1 ring-border">
              {periods.map((p) => (
                <Link
                  key={p.label}
                  href={p.href}
                  aria-current={p.active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-7 items-center rounded-md px-2.5 text-sm transition-colors",
                    p.active
                      ? "bg-secondary font-medium text-secondary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p.label}
                </Link>
              ))}
            </nav>
          </div>
        }
      />

      <StatGrid>
        <StatCard
          label="Recebido no período"
          value={formatCurrency(totals.receivedCents)}
          icon={TrendingUp}
        />
        <StatCard
          label="Despesas no período"
          value={formatCurrency(totals.expenseCents)}
          hint={
            report.payableCents > 0
              ? `${formatCurrency(report.payableCents)} ainda a pagar`
              : "nada a pagar"
          }
          icon={TrendingDown}
        />
        <StatCard
          label="Resultado"
          value={formatCurrency(totals.resultCents)}
          hint={margin === null ? "sem receita no período" : `margem de ${margin}%`}
          icon={Wallet}
          positive={totals.resultCents > 0}
          alert={totals.resultCents < 0}
        />
        <StatCard
          label="Receita recorrente mensal"
          value={formatCurrency(report.mrrCents)}
          hint={`${report.recurringCount} ${report.recurringCount === 1 ? "serviço recorrente ativo" : "serviços recorrentes ativos"}`}
          icon={Repeat}
        />
      </StatGrid>

      <Card>
        <CardHeader>
          <CardTitle>Fluxo de caixa mensal</CardTitle>
          <CardDescription>Passe o mouse sobre um mês para ver os valores.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <CashflowChart months={report.months} />
          <Table responsive>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Mês</TableHead>
                <TableHead className="text-right">Recebido</TableHead>
                <TableHead className="text-right">Despesas</TableHead>
                <TableHead className="text-right">Resultado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.months.map((m) => {
                const result = m.receivedCents - m.expenseCents;
                return (
                  <TableRow key={m.key}>
                    <TableCell>{monthName(m.key)}</TableCell>
                    <TableCell label="Recebido" className="text-right tabular-nums">
                      {formatCurrency(m.receivedCents)}
                    </TableCell>
                    <TableCell label="Despesas" className="text-right tabular-nums">
                      {formatCurrency(m.expenseCents)}
                    </TableCell>
                    <TableCell
                      label="Resultado"
                      className={cn(
                        "text-right font-medium tabular-nums",
                        result < 0 && "text-red-700 dark:text-red-300",
                      )}
                    >
                      {formatCurrency(result)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                <TableCell label="Recebido" className="text-right tabular-nums">
                  {formatCurrency(totals.receivedCents)}
                </TableCell>
                <TableCell label="Despesas" className="text-right tabular-nums">
                  {formatCurrency(totals.expenseCents)}
                </TableCell>
                <TableCell
                  label="Resultado"
                  className={cn(
                    "text-right tabular-nums",
                    totals.resultCents < 0 && "text-red-700 dark:text-red-300",
                  )}
                >
                  {formatCurrency(totals.resultCents)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>A receber</CardTitle>
            <CardDescription>Cobranças em aberto hoje.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <CalendarClock className="size-4" /> A vencer ({receivable.upcomingCount})
              </span>
              <span className="font-semibold tabular-nums">
                {formatCurrency(receivable.upcomingCents)}
              </span>
            </div>
            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">Vencidas ({receivable.overdueCount})</span>
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    receivable.overdueCents > 0 && "text-red-700 dark:text-red-300",
                  )}
                >
                  {formatCurrency(receivable.overdueCents)}
                </span>
              </div>
              {receivable.aging.map((b) => (
                <div key={b.label} className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span>
                    {b.label} ({b.count})
                  </span>
                  <span className="tabular-nums">{formatCurrency(b.cents)}</span>
                </div>
              ))}
            </div>
            <Link
              href="/admin/financeiro?status=overdue"
              className="inline-block text-xs text-primary hover:underline"
            >
              Ver cobranças vencidas
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Maiores clientes</CardTitle>
            <CardDescription>Recebido no período.</CardDescription>
          </CardHeader>
          <CardContent>
            {report.topClients.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Nenhum pagamento no período.
              </p>
            ) : (
              <ul className="space-y-3">
                {report.topClients.map((c) => (
                  <li key={c.companyId} className="space-y-1 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/admin/clientes/${c.companyId}`}
                        className="truncate hover:text-primary"
                      >
                        {c.name}
                      </Link>
                      <span className="shrink-0 tabular-nums">{formatCurrency(c.cents)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-foreground/[0.06]">
                      <div
                        className="h-full rounded-full bg-[#2a78d6] dark:bg-[#3987e5]"
                        style={{ width: `${(c.cents / maxClient) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Despesas por categoria</CardTitle>
            <CardDescription>Lançadas no período.</CardDescription>
          </CardHeader>
          <CardContent>
            {report.byCategory.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Nenhuma despesa no período.{" "}
                <Link href="/admin/financeiro/despesas" className="text-primary hover:underline">
                  Lançar despesas
                </Link>
              </p>
            ) : (
              <ul className="space-y-3">
                {report.byCategory.map((c) => (
                  <li key={c.name} className="space-y-1 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                        <span className="truncate">{c.name}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatCurrency(c.cents)}
                        <span className="ml-1 text-xs text-muted-foreground">
                          {Math.round((c.cents / Math.max(1, totals.expenseCents)) * 100)}%
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-foreground/[0.06]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(c.cents / maxCategory) * 100}%`, backgroundColor: c.color }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

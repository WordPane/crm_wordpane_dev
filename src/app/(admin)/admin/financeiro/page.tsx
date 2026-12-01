import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { ChartNoAxesColumn, Clock, Plus, Wallet } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ChargeStatusChip } from "@/components/chips";
import { ChargeActionsMenu } from "@/components/finance/charge-actions-menu";
import { ChargeFilters } from "@/components/finance/charge-filters";
import { DownloadInvoicesButton } from "@/components/finance/download-invoices-button";
import { ExportCsvButton } from "@/components/reports/export-csv-button";
import { Button } from "@/components/ui/button";
import { exportChargesCsv } from "@/server/actions/reports";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireUser } from "@/lib/access/permissions";
import type { Charge } from "@/lib/db/schema";
import { listCompanies } from "@/lib/queries/companies";
import { financeSummary, listCharges, type ChargeFilters as ChargeQueryFilters } from "@/lib/queries/finance";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, isOverdue } from "@/lib/utils/format";
import { parsePeriod } from "@/lib/utils/period";
import {
  chargeBillingTypeLabels,
  chargePortfolioOptions,
  chargeStatuses,
} from "@/lib/validations/finance";

export const metadata: Metadata = { title: "Financeiro" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string | string[];
    empresa?: string | string[];
    periodo?: string | string[];
    base?: string | string[];
    carteira?: string | string[];
  }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "financeiro");

  const params = await searchParams;
  const statusParam = first(params.status);
  const status = (chargeStatuses as readonly string[]).includes(statusParam)
    ? (statusParam as Charge["status"])
    : "";
  const companyId = first(params.empresa);
  const periodo = first(params.periodo);
  const base = first(params.base) === "pagamento" ? "pagamento" : "";

  const portfolio = chargePortfolioOptions.find((option) => option.value === first(params.carteira))?.value;
  const filters: ChargeQueryFilters = {
    portfolio,
    status: status || undefined,
    companyId: companyId || undefined,
    period: parsePeriod(periodo || undefined) ?? undefined,
    dateBase: base === "pagamento" ? "pagamento" : "vencimento",
  };
  const [items, summary, companies] = await Promise.all([
    listCharges(user, filters),
    financeSummary(user),
    listCompanies(user),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financeiro"
        description="Cobranças enviadas ao Asaas e serviços ativados."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" render={<Link href="/admin/financeiro/horas" />}><Clock />Horas a faturar</Button>
            <Button variant="outline" render={<Link href="/admin/financeiro/relatorios/horas" />}><ChartNoAxesColumn />Relatório de horas</Button>
            <ExportCsvButton
              filename="cobrancas.csv"
              action={exportChargesCsv.bind(null, filters)}
              label="Exportar CSV"
            />
            <Button
              variant="outline"
              render={<Link href="/admin/financeiro/servicos" />}
            >
              <Wallet />
              Serviços
            </Button>
            <Button render={<Link href="/admin/financeiro/nova" />}>
              <Plus />
              Nova cobrança
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="py-4">
            <p className="text-xs text-muted-foreground">Em aberto</p>
            <p className="text-xl font-extrabold">
              {formatCurrency(summary.openCents)}
            </p>
            <p className="text-xs text-muted-foreground">
              {summary.openCount}{" "}
              {summary.openCount === 1 ? "cobrança" : "cobranças"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs text-muted-foreground">Vencidas</p>
            <p className="text-xl font-extrabold text-red-700 dark:text-red-300">
              {summary.overdueCount}
            </p>
            <p className="text-xs text-muted-foreground">
              {summary.overdueCount === 1
                ? "cobrança vencida"
                : "cobranças vencidas"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs text-muted-foreground">Recebido no mês</p>
            <p className="text-xl font-extrabold text-primary">
              {formatCurrency(summary.receivedThisMonthCents)}
            </p>
            <p className="text-xs text-muted-foreground">pagos e confirmados</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChargeFilters
          portfolio={portfolio}
          status={status}
          companyId={companyId}
          periodo={periodo}
          base={base}
          companies={companies.map((c) => ({
            id: c.id,
            name: c.nomeFantasia || c.razaoSocial,
          }))}
        />
        <DownloadInvoicesButton />
      </div>

      {items.length === 0 ? (
        <Card>
          <EmptyState icon={Wallet}>
            <p className="font-medium">Nenhuma cobrança encontrada</p>
            <p className="text-sm text-muted-foreground">
              {status || companyId || periodo || portfolio
                ? "Ajuste os filtros para ver mais resultados."
                : "Crie a primeira cobrança para um cliente."}
            </p>
          </EmptyState>
        </Card>
      ) : (
        <Card>
          <Table responsive>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Descrição</TableHead>
                <TableHead>Empresa</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Vencimento</TableHead>
                <TableHead>Pagamento</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-4 text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((charge) => (
                <TableRow key={charge.id}>
                  <TableCell className="max-w-64 pl-4">
                    <span className="block font-medium">
                      {charge.description}
                    </span>
                  </TableCell>
                  <TableCell label="Empresa" className="text-muted-foreground">
                    {charge.company.name}
                  </TableCell>
                  <TableCell label="Valor" className="text-right font-medium">
                    {formatCurrency(charge.valueCents)}
                  </TableCell>
                  <TableCell
                    label="Vencimento"
                    className={cn(
                      charge.status === "pending" && isOverdue(charge.dueDate)
                        ? "text-red-700 dark:text-red-300"
                        : "text-muted-foreground",
                    )}
                  >
                    {formatDate(charge.dueDate)}
                  </TableCell>
                  <TableCell label="Pagamento" className="text-muted-foreground">
                    {chargeBillingTypeLabels[charge.billingType]}
                  </TableCell>
                  <TableCell label="Status">
                    <ChargeStatusChip status={charge.status} />
                  </TableCell>
                  <TableCell label="Ações" className="pr-4">
                    <ChargeActionsMenu
                      chargeId={charge.id}
                      description={charge.description}
                      valueCents={charge.valueCents}
                      billingType={charge.billingType}
                      dueDate={charge.dueDate}
                      status={charge.status}
                      invoiceUrl={charge.invoiceUrl}
                      invoice={charge.invoice}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

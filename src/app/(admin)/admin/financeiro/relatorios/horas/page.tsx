import { ArrowLeft, ClipboardCheck, Clock, Gift, Receipt, Timer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { assertModulePage } from "@/lib/access/module-guard";
import { requireUser } from "@/lib/access/permissions";
import { getHoursReport } from "@/lib/queries/hours-report";
import { businessToday } from "@/lib/utils/format";
import { formatMinutes } from "@/lib/validations/time";

export const metadata: Metadata = { title: "Relatório de horas" };

const date = z.iso.date().refine(value => value >= "0001-01-01");
const uuid = z.uuid();
const metrics = [
  { key: "worked", label: "Trabalhadas", icon: Clock },
  { key: "billable", label: "Faturáveis", icon: Timer },
  { key: "pending", label: "A faturar", icon: ClipboardCheck },
  { key: "billed", label: "Faturadas", icon: Receipt },
  { key: "courtesy", label: "Cortesia", icon: Gift },
] as const;

type Totals = Record<(typeof metrics)[number]["key"], number>;
function summarize(rows: Totals[]): Totals {
  return rows.reduce((sum, row) => ({
    worked: sum.worked + row.worked,
    billable: sum.billable + row.billable,
    pending: sum.pending + row.pending,
    billed: sum.billed + row.billed,
    courtesy: sum.courtesy + row.courtesy,
  }), { worked: 0, billable: 0, pending: 0, billed: 0, courtesy: 0 });
}

function HoursBreakdown({ totals }: { totals: Totals }) {
  const other = totals.worked - totals.pending - totals.billed - totals.courtesy;
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs tabular-nums sm:grid-cols-5 sm:text-right">
      {metrics.map(({ key, label }) => (
        <div key={key}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 font-semibold">{formatMinutes(totals[key])}</dd>
        </div>
      ))}
      {other > 0 && <div className="col-span-full text-muted-foreground">
        <dt className="inline">Em outra situação de cobrança · </dt>
        <dd className="inline font-medium">{formatMinutes(other)}</dd>
      </div>}
    </dl>
  );
}

export default async function HoursReportPage({ searchParams }: {
  searchParams: Promise<{ inicio?: string; fim?: string; cliente?: string }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "financeiro");
  const params = await searchParams;
  const today = businessToday();
  const from = date.safeParse(params.inicio).data ?? today.slice(0, 7) + "-01";
  const to = date.safeParse(params.fim).data ?? today;
  const companyId = uuid.safeParse(params.cliente).data;
  const invalidRange = from > to;
  const { rows, options } = await getHoursReport(user, { from, to, companyId });
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = groups.get(row.companyId);
    if (group) group.push(row);
    else groups.set(row.companyId, [row]);
  }
  const totals = summarize(rows);

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <PageHeader title="Relatório de horas"
        description="Acompanhe as horas finalizadas por cliente e projeto no período."
        actions={<Button variant="outline" render={<Link href="/admin/financeiro" />}><ArrowLeft />Financeiro</Button>} />
      <form action="/admin/financeiro/relatorios/horas"
        className="grid min-w-0 grid-cols-2 items-end gap-3 md:grid-cols-[minmax(0,10rem)_minmax(0,10rem)_minmax(0,16rem)_auto] md:justify-start">
        <div className="grid min-w-0 gap-1.5"><Label htmlFor="report-hours-from">De</Label>
          <Input id="report-hours-from" type="date" name="inicio" className="min-w-0" defaultValue={from} required /></div>
        <div className="grid min-w-0 gap-1.5"><Label htmlFor="report-hours-to">Até</Label>
          <Input id="report-hours-to" type="date" name="fim" className="min-w-0" defaultValue={to} required /></div>
        <div className="col-span-2 grid min-w-0 gap-1.5 md:col-span-1">
          <Label htmlFor="report-hours-company">Cliente</Label>
          <select id="report-hours-company" name="cliente" defaultValue={companyId ?? ""}
            className="h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm">
            <option value="">Todos os clientes</option>
            {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </div>
        <Button type="submit">Filtrar</Button>
      </form>
      {invalidRange ? <p role="alert" className="text-sm text-destructive">A data inicial precisa ser anterior ou igual à final.</p> : <>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">{metrics.map(({ key, label, icon }) =>
          <StatCard key={key} label={label} icon={icon} value={formatMinutes(totals[key])} />)}
        </div>
        {!rows.length && <Card><EmptyState icon={Clock}><p>Nenhuma hora finalizada neste período.</p></EmptyState></Card>}
        {[...groups.entries()].map(([id, group]) => (
          <Card key={id}>
            <CardHeader className="space-y-2">
              <CardTitle className="wrap-anywhere">{group[0].companyName}</CardTitle>
              <HoursBreakdown totals={summarize(group)} />
            </CardHeader>
            <CardContent className="divide-y border-t">
              {group.map(row => <div key={row.projectId}
                className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(15rem,1fr)] sm:items-start">
                <h3 className="min-w-0 text-sm font-medium wrap-anywhere">{row.projectName}</h3>
                <HoursBreakdown totals={row} />
              </div>)}
            </CardContent>
          </Card>
        ))}
      </>}
    </div>
  );
}

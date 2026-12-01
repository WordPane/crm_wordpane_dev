import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Clock } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { assertModulePage } from "@/lib/access/module-guard";
import { requireUser } from "@/lib/access/permissions";
import { BillingPreviewSelection } from "@/components/time/billing-preview-selection";
import { getBillableHoursPreview, getBillingPreviewEntries } from "@/lib/queries/billable-hours";
import { businessToday, formatCurrency, formatDate } from "@/lib/utils/format";
import { formatMinutes, minutesToValueCents } from "@/lib/validations/time";

export const metadata: Metadata = { title: "Horas a faturar" };

export default async function BillableHoursPage({ searchParams }: { searchParams: Promise<{ projeto?: string }> }) {
  const user = await requireUser();
  assertModulePage(user, "financeiro");
  const rows = await getBillableHoursPreview(user);
  const selected = (await searchParams).projeto;
  const selectedProject = rows.find(row => row.projectId === selected);
  const entries = selectedProject ? await getBillingPreviewEntries(user, selectedProject.projectId) : [];
  const today = businessToday();
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = groups.get(row.companyId);
    if (group) group.push(row);
    else groups.set(row.companyId, [row]);
  }
  return <div className="space-y-6">
    <PageHeader title="Horas a faturar" description="Lançamentos faturáveis já finalizados que aguardam cobrança."
      actions={<>
        <Button variant="outline" render={<Link href="/admin/financeiro" />}><ArrowLeft />Financeiro</Button>
        <Button variant="outline" render={<Link href="/admin/financeiro/relatorios/horas" />}>Relatório de horas</Button>
      </>} />
    {rows.length === 0 && <Card><EmptyState icon={Clock}><p>Nenhuma hora pendente de faturamento na sua carteira.</p></EmptyState></Card>}
    {[...groups.entries()].map(([companyId, group]) => <Card key={companyId}>
      <CardHeader><CardTitle>{group[0].companyName}</CardTitle></CardHeader>
      <CardContent className="divide-y">
        {group.map(row => <div key={row.projectId} id={'projeto-' + row.projectId} className="space-y-3 py-3 first:pt-0 last:pb-0">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-semibold wrap-anywhere">{row.projectName}</h3>
              <p className="text-sm text-muted-foreground">{formatMinutes(row.minutes)} · {row.entryCount} {row.entryCount === 1 ? "lançamento" : "lançamentos"} · Desde {formatDate(row.oldestEndedAt)}</p>
              <p className="text-sm">{row.hourlyRateCents ? `${formatCurrency(row.hourlyRateCents)}/h · Estimativa de ${formatCurrency(minutesToValueCents(row.minutes, row.hourlyRateCents))}` : "Tarifa por hora a definir"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" render={<Link href={`/admin/financeiro/horas${selected === row.projectId ? "" : "?projeto=" + row.projectId}#projeto-${row.projectId}`} />}>
                {selected === row.projectId ? "Recolher" : "Ver lançamentos"}
              </Button>
            </div>
          </div>
          {selected === row.projectId && <BillingPreviewSelection entries={entries} projectId={row.projectId}
            projectName={row.projectName} today={today} hourlyRateCents={row.hourlyRateCents} />}
        </div>)}
      </CardContent>
    </Card>)}
  </div>;
}

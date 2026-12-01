import type { Metadata } from "next";
import { ArrowRight, CalendarDays, ChevronRight, FileText, FolderKanban, Inbox, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StatusColorChip } from "@/components/chips";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { StatCard, StatGrid } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ForbiddenError, requireUser } from "@/lib/access/permissions";
import { getPortalDashboard } from "@/lib/queries/portal";
import { formatCurrency, formatDate, formatQuoteNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Início" };

export default async function PortalDashboardPage() {
  const user = await requireUser();
  let data;
  try {
    data = await getPortalDashboard(user);
  } catch (error) {
    if (error instanceof ForbiddenError) notFound();
    throw error;
  }

  const firstName = user.name.split(" ")[0] || user.name;
  const activeProjects = data.projects
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.name.localeCompare(b.name, "pt-BR"))
    .slice(0, 4);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Olá, ${firstName}`}
        actions={
          <Button render={<Link href="/portal/demandas/nova" />}>
            <Plus /> Nova demanda
          </Button>
        }
      />

      <StatGrid>
        <StatCard label="Projetos ativos" value={data.activeProjects} icon={FolderKanban} href="/portal/projetos" />
        <StatCard label="Demandas em aberto" value={data.openDemands} icon={Inbox} href="/portal/demandas" />
        <StatCard label="Orçamentos a aprovar" value={data.pendingQuotes} icon={FileText} href="/portal/orcamentos" />
        <StatCard label="Cobranças em aberto" value={formatCurrency(data.openChargesCents)} icon={Wallet} href="/portal/financeiro" />
      </StatGrid>

      {(data.pendingQuotesList.length > 0 || data.overdueChargesCount > 0) && (
        <Card>
          <CardHeader><CardTitle>Para sua atenção</CardTitle></CardHeader>
          <CardContent className="divide-y divide-border">
            {data.overdueChargesCount > 0 && (
              <Link href="/portal/financeiro#cobrancas-vencidas" className="flex items-center gap-3 py-3 text-sm first:pt-0 last:pb-0 hover:text-primary">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive"><Wallet className="size-4" /></span>
                <span className="min-w-0 flex-1 font-semibold">
                  {data.overdueChargesCount} {data.overdueChargesCount === 1 ? "cobrança vencida" : "cobranças vencidas"}
                </span>
                <span className="hidden text-xs text-muted-foreground sm:inline">Consultar financeiro</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            )}
            {data.pendingQuotesList.map((quote) => (
              <Link key={quote.id} href={`/portal/orcamentos/${quote.id}`} className="flex items-center gap-3 py-3 text-sm first:pt-0 last:pb-0 hover:text-primary">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-400/10 text-amber-700 dark:text-amber-300"><FileText className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{quote.title}</span>
                  <span className="block text-xs text-muted-foreground">{formatQuoteNumber(quote.number)} · Aguardando aprovação</span>
                </span>
                <span className="shrink-0 font-medium tabular-nums">{formatCurrency(quote.totalCents)}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Projetos em andamento</CardTitle>
            <CardAction>
              <Link href="/portal/projetos" className="section-link" aria-label="Ver todos os projetos">Ver todos <ArrowRight /></Link>
            </CardAction>
          </CardHeader>
          {activeProjects.length > 0 ? (
            <CardContent className="divide-y divide-border">
              {activeProjects.map((project) => {
                const progress = project.totalTasks ? Math.round(100 * project.doneTasks / project.totalTasks) : 0;
                return (
                  <Link key={project.id} href={`/portal/projetos/${project.id}`} className="block space-y-2 py-3 first:pt-0 last:pb-0 hover:text-primary">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 text-sm font-semibold wrap-anywhere">{project.name}</span>
                      {project.status && <StatusColorChip name={project.status.name} color={project.status.color} />}
                    </div>
                    {project.totalTasks > 0 && (
                      <div className="flex items-center gap-3">
                        <Progress value={progress} aria-label={`Progresso de ${project.name}`} className="flex-1" />
                        <span className="text-xs text-muted-foreground tabular-nums">{progress}%</span>
                      </div>
                    )}
                    {project.dueDate && <p className="text-xs text-muted-foreground">Entrega em {formatDate(project.dueDate)}</p>}
                  </Link>
                );
              })}
            </CardContent>
          ) : (
            <EmptyState icon={FolderKanban}><p className="font-medium">Nenhum projeto em andamento.</p></EmptyState>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Próximas entregas</CardTitle>
            <CardAction>
              <Link href="/portal/agenda" className="section-link">Ver agenda <ArrowRight /></Link>
            </CardAction>
          </CardHeader>
          {data.upcomingTasks.length > 0 ? (
            <CardContent className="divide-y divide-border">
              {data.upcomingTasks.map((task) => (
                <Link key={task.id} href={`/portal/projetos/${task.projectId}/tarefas/${task.id}`} className="flex items-center gap-3 py-3 text-sm first:pt-0 last:pb-0 hover:text-primary">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{task.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{task.projectName}</span>
                  </span>
                  <time dateTime={task.dueDate} className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatDate(task.dueDate)}</time>
                </Link>
              ))}
            </CardContent>
          ) : (
            <EmptyState icon={CalendarDays}><p className="font-medium">Nenhuma entrega com data marcada.</p></EmptyState>
          )}
        </Card>
      </div>
    </div>
  );
}

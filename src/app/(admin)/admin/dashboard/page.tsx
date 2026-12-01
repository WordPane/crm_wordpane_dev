import type { Metadata } from "next";
import {
  ArrowDownToLine,
  CalendarClock,
  ChevronRight,
  Clock3,
  FileText,
  FolderKanban,
  ListChecks,
  MessageSquare,
  Paperclip,
  PhoneCall,
  Sparkles,
  Target,
  TriangleAlert,
  Trophy,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { ActivityTimeline } from "@/components/activities/activity-timeline";
import { CommentExcerpt } from "@/components/dashboard/comment-excerpt";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import { SalesToday } from "@/components/dashboard/sales-today";
import { StatCard, StatGrid, type StatCardProps } from "@/components/stat-card";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireTeam, requireUser } from "@/lib/access/permissions";
import { getAdminDashboard } from "@/lib/queries/dashboard";
import { getDealSummary } from "@/lib/queries/deals";
import { getSalesToday } from "@/lib/queries/meetings";
import { formatCurrency, formatDate, formatFileSize, timeAgo } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Dashboard" };

function DueChip({ daysLeft }: { daysLeft: number }) {
  if (daysLeft < 0) {
    const days = -daysLeft;
    return (
      <span className="inline-flex shrink-0 items-center rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-0.5 text-[0.72rem] font-semibold whitespace-nowrap text-destructive">
        vencido há {days} {days === 1 ? "dia" : "dias"}
      </span>
    );
  }
  if (daysLeft === 0) return <span className="chip">vence hoje</span>;
  return (
    <span className="chip">
      em {daysLeft} {daysLeft === 1 ? "dia" : "dias"}
    </span>
  );
}

function SectionLabel({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-base font-semibold text-foreground transition-colors hover:text-foreground"
    >
      {children}
      <ChevronRight className="size-3.5" />
    </Link>
  );
}

function EmptySection({
  icon: Icon,
  message,
}: {
  icon: LucideIcon;
  message: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <Icon className="size-10 text-muted-foreground/40" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

/** Linha de stat com mini barra de proporção (card Operação). */
function OpRow({
  label,
  value,
  total,
  alert = false,
  href,
}: {
  label: string;
  value: number;
  total: number;
  alert?: boolean;
  /** Quando presente, a linha vira link (ex.: lista filtrada de tarefas). */
  href?: string;
}) {
  const pct = total > 0 ? Math.max(Math.round((value / total) * 100), value > 0 ? 4 : 0) : 0;
  const body = (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span
          className={
            alert && value > 0
              ? "font-semibold text-destructive"
              : "font-semibold"
          }
        >
          {value}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-all ${alert ? "bg-destructive" : "bg-primary"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
  if (!href) return body;
  return (
    <Link href={href} className="block rounded-md transition-opacity hover:opacity-70">
      {body}
    </Link>
  );
}

export default async function AdminDashboardPage() {
  const user = await requireUser();
  requireTeam(user);

  const {
    counts,
    revenueByMonth,
    receivables,
    upcoming,
    activities,
    uploads,
    comments,
  } = await getAdminDashboard(user);
  const [salesToday, sales] = await Promise.all([
    getSalesToday(user),
    getDealSummary(user),
  ]);

  const salesCards: StatCardProps[] = [
    {
      label: "Em negociação",
      value: formatCurrency(sales.openValueCents),
      hint: `${sales.openCount} ${sales.openCount === 1 ? "oportunidade aberta" : "oportunidades abertas"}`,
      icon: Target,
      href: "/admin/vendas",
    },
    {
      label: "Novos leads",
      value: sales.newLast7Days,
      hint:
        sales.newFromSiteLast7Days > 0
          ? `últimos 7 dias · ${sales.newFromSiteLast7Days} pelo site`
          : "últimos 7 dias",
      icon: Sparkles,
      href: "/admin/vendas",
    },
    {
      label: "Ganho no mês",
      value: formatCurrency(sales.wonMonthValueCents),
      hint: `${sales.wonMonthCount} ${sales.wonMonthCount === 1 ? "venda fechada" : "vendas fechadas"}`,
      icon: Trophy,
      positive: sales.wonMonthCount > 0,
      href: "/admin/vendas",
    },
    {
      label: "Retornos atrasados",
      value: sales.overdueFollowUps,
      hint: sales.overdueFollowUps > 0 ? "clientes esperando contato" : "tudo em dia",
      icon: PhoneCall,
      alert: sales.overdueFollowUps > 0,
      href: "/admin/vendas",
    },
  ];

  const financeCards: StatCardProps[] = [
    {
      label: "Recebido no mês",
      value: formatCurrency(counts.chargesReceivedMonthCents),
      icon: ArrowDownToLine,
      positive: counts.chargesReceivedMonthCents > 0,
      href: "/admin/financeiro",
    },
    {
      label: "Cobranças em aberto",
      value: formatCurrency(counts.chargesOpenCents),
      hint: `${counts.chargesOpen} ${counts.chargesOpen === 1 ? "cobrança" : "cobranças"}`,
      icon: Clock3,
      href: "/admin/financeiro",
    },
    {
      label: "Cobranças vencidas",
      value: counts.chargesOverdue,
      icon: TriangleAlert,
      alert: counts.chargesOverdue > 0,
      href: "/admin/financeiro?status=overdue",
    },
    {
      label: "Orçamentos aguardando",
      value: counts.quotesPending,
      icon: FileText,
      href: "/admin/orcamentos?status=sent",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="dashboard-heading">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "America/Sao_Paulo" }).format(new Date())}
          </p>
        </div>
        <Button variant="outline" render={<Link href="/admin/agenda" />}>
          <CalendarClock /> Abrir agenda
        </Button>
      </div>

      {/* ─── Vendas ─── */}
      <section className="space-y-3">
        <SectionLabel href="/admin/vendas">Vendas</SectionLabel>
        <StatGrid>
          {salesCards.map((card) => (
            <StatCard key={card.label} {...card} />
          ))}
        </StatGrid>
      </section>

      {/* ─── Financeiro ─── */}
      <section className="space-y-3">
        <SectionLabel href="/admin/financeiro">Financeiro</SectionLabel>
        <StatGrid>
          {financeCards.map((card) => (
            <StatCard key={card.label} {...card} />
          ))}
        </StatGrid>
      </section>

      {/* ─── Vendas do dia ─── */}
      <SalesToday items={salesToday} />

      {/* ─── Receita (largura total) ─── */}
      <Card>
        <CardHeader>
          <CardTitle>Receita</CardTitle>
          <CardDescription>
            Cobranças pagas nos últimos 6 meses.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RevenueChart data={revenueByMonth} />
        </CardContent>
      </Card>

      {/* ─── Vencimentos + atividades ─── */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Próximos vencimentos</CardTitle>
            <CardDescription>
              Projetos e tarefas vencidos ou com prazo nos próximos 30 dias.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {upcoming.length === 0 ? (
              <EmptySection
                icon={CalendarClock}
                message="Nenhum prazo vencido ou próximo. Bom ritmo!"
              />
            ) : (
              <ul className="divide-y divide-border">
                {upcoming.map((item) => {
                  const Icon = item.kind === "project" ? FolderKanban : ListChecks;
                  return (
                    <li
                      key={`${item.kind}-${item.id}`}
                      className="flex items-center gap-3 py-3 first:rounded-t-xl first:pt-0 last:rounded-b-xl last:pb-0"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted ring-1 ring-border">
                        <Icon className="size-3.5 text-muted-foreground" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={item.href}
                          className="block truncate text-sm font-medium transition-colors hover:text-primary"
                        >
                          {item.title}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.subtitle} · {formatDate(item.dueDate)}
                        </p>
                      </div>
                      <DueChip daysLeft={item.daysLeft} />
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Atividades recentes</CardTitle>
            <CardDescription>
              O que aconteceu nas empresas do seu escopo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ActivityTimeline activities={activities} />
          </CardContent>
        </Card>
      </div>

      {/* ─── A receber + operação ─── */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>A receber</CardTitle>
            <CardDescription>
              Cobranças em aberto por ordem de vencimento.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {receivables.length === 0 ? (
              <EmptySection
                icon={Wallet}
                message="Nenhuma cobrança em aberto."
              />
            ) : (
              <ul className="divide-y divide-border">
                {receivables.map((charge) => (
                  <li
                    key={charge.id}
                    className="flex items-center gap-3 py-3 first:rounded-t-xl first:pt-0 last:rounded-b-xl last:pb-0"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted ring-1 ring-border">
                      <Wallet className="size-3.5 text-muted-foreground" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        href="/admin/financeiro"
                        className="block truncate text-sm font-medium transition-colors hover:text-primary"
                      >
                        {charge.description}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {charge.companyName} · {formatCurrency(charge.valueCents)}
                      </p>
                    </div>
                    <DueChip daysLeft={charge.daysLeft} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Operação</CardTitle>
            <CardDescription>
              Prazos e responsáveis das tarefas em aberto.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
                Tarefas
              </p>
              <OpRow
                label="Vencidas"
                value={counts.tasksOverdue}
                total={counts.tasksOpen}
                alert
                href="/admin/tarefas?vencimento=vencidas"
              />
              <OpRow
                label="Vencem esta semana"
                value={counts.tasksDueWeek}
                total={counts.tasksOpen}
                href="/admin/tarefas?vencimento=semana"
              />
              <OpRow
                label="Sem responsável"
                value={counts.tasksUnassigned}
                total={counts.tasksOpen}
                alert
                href="/admin/tarefas?responsavel=sem"
              />
            </div>
            <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
              <span className="text-muted-foreground">Tarefas em aberto</span>
              <span className="font-semibold">{counts.tasksOpen}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ─── Secundário ─── */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Últimos uploads</CardTitle>
            <CardDescription>
              Arquivos anexados recentemente por equipe e clientes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {uploads.length === 0 ? (
              <EmptySection
                icon={Paperclip}
                message="Nenhum arquivo enviado ainda."
              />
            ) : (
              <ul className="divide-y divide-border">
                {uploads.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center gap-3 py-3 first:rounded-t-xl first:pt-0 last:rounded-b-xl last:pb-0"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted ring-1 ring-border">
                      <Paperclip className="size-3.5 text-muted-foreground" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <a
                        href={file.href}
                        className="block truncate text-sm font-medium transition-colors hover:text-primary"
                      >
                        {file.fileName}
                      </a>
                      <p className="truncate text-xs text-muted-foreground">
                        {[file.origin, file.uploaderName, timeAgo(file.createdAt)]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatFileSize(file.fileSize)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Últimos comentários</CardTitle>
            <CardDescription>
              Discussões mais recentes nas tarefas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {comments.length === 0 ? (
              <EmptySection
                icon={MessageSquare}
                message="Nenhum comentário registrado ainda."
              />
            ) : (
              <ul className="divide-y divide-border">
                {comments.map((comment) => (
                  <li
                    key={comment.id}
                    className="flex items-start gap-3 py-3 first:rounded-t-xl first:pt-0 last:rounded-b-xl last:pb-0"
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted ring-1 ring-border">
                      <MessageSquare className="size-3.5 text-muted-foreground" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <span className="font-medium">
                          {comment.authorName ?? "Alguém"}
                        </span>{" "}
                        <span className="text-muted-foreground">em</span>{" "}
                        <Link
                          href={comment.href}
                          className="font-medium transition-colors hover:text-primary"
                        >
                          {comment.taskTitle}
                        </Link>
                      </p>
                      <div className="mt-0.5">
                        <CommentExcerpt
                          body={comment.body}
                          mentionNames={comment.mentionNames}
                          taskMentions={comment.taskMentions}
                        />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground/70">
                        {timeAgo(comment.createdAt)}
                      </p>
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

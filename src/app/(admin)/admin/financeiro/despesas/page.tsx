import { assertModulePage } from "@/lib/access/module-guard";
import { addMonths, endOfMonth, format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronLeft, ChevronRight, CircleCheck, Clock, Receipt } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { ExpensesTable } from "@/components/expenses/expenses-table";
import { StatCard, StatGrid } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/access/permissions";
import { listCompanies } from "@/lib/queries/companies";
import { listExpenseCategories, listExpenses } from "@/lib/queries/expenses";
import { listProjects } from "@/lib/queries/projects";
import { cn } from "@/lib/utils";
import { businessToday, formatCurrency } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Despesas" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{
    mes?: string | string[];
    categoria?: string | string[];
    situacao?: string | string[];
  }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "financeiro");
  if (user.role !== "super_admin") notFound();

  const params = await searchParams;
  const today = businessToday();
  const monthParam = first(params.mes);
  const monthKey = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : today.slice(0, 7);
  const monthStart = parseISO(`${monthKey}-01`);
  const categoryId = first(params.categoria);
  const situacao = first(params.situacao);
  const paid = situacao === "pagas" ? true : situacao === "a-pagar" ? false : undefined;

  const [items, allInMonth, categories, companies, projects] = await Promise.all([
    listExpenses(user, {
      from: `${monthKey}-01`,
      to: format(endOfMonth(monthStart), "yyyy-MM-dd"),
      categoryId: categoryId || undefined,
      paid,
    }),
    listExpenses(user, {
      from: `${monthKey}-01`,
      to: format(endOfMonth(monthStart), "yyyy-MM-dd"),
    }),
    listExpenseCategories(),
    listCompanies(user),
    listProjects(user),
  ]);

  function href(overrides: Record<string, string>) {
    const p = new URLSearchParams();
    const current: Record<string, string> = {
      mes: monthKey === today.slice(0, 7) ? "" : monthKey,
      categoria: categoryId,
      situacao,
    };
    for (const [k, v] of Object.entries({ ...current, ...overrides })) if (v) p.set(k, v);
    const qs = p.toString();
    return qs ? `/admin/financeiro/despesas?${qs}` : "/admin/financeiro/despesas";
  }

  const total = allInMonth.reduce((s, e) => s + e.amountCents, 0);
  const paidCents = allInMonth.filter((e) => e.paid).reduce((s, e) => s + e.amountCents, 0);
  const pendingCents = total - paidCents;
  const rawLabel = format(monthStart, "MMMM 'de' yyyy", { locale: ptBR });
  const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
  const isCurrentMonth = monthKey === today.slice(0, 7);

  const chip = (active: boolean) =>
    cn(
      "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-sm ring-1 transition-colors",
      active
        ? "bg-primary/10 font-medium text-primary ring-primary/30"
        : "text-muted-foreground ring-border hover:text-foreground",
    );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Despesas"
        description="Custos da empresa. Entram no resultado dos relatórios financeiros."
        actions={
          <div className="flex flex-wrap items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              render={<Link href={href({ mes: format(addMonths(monthStart, -1), "yyyy-MM") })} />}
              aria-label="Mês anterior"
            >
              <ChevronLeft />
            </Button>
            <span className="w-40 text-center text-sm font-semibold">{label}</span>
            <Button
              variant="outline"
              size="icon-sm"
              render={<Link href={href({ mes: format(addMonths(monthStart, 1), "yyyy-MM") })} />}
              aria-label="Próximo mês"
            >
              <ChevronRight />
            </Button>
            {!isCurrentMonth && (
              <Button variant="ghost" size="sm" render={<Link href={href({ mes: "" })} />}>
                Mês atual
              </Button>
            )}
          </div>
        }
      />

      <StatGrid>
        <StatCard label="Total do mês" value={formatCurrency(total)} icon={Receipt} hint={`${allInMonth.length} ${allInMonth.length === 1 ? "lançamento" : "lançamentos"}`} />
        <StatCard label="Pago" value={formatCurrency(paidCents)} icon={CircleCheck} />
        <StatCard
          label="A pagar"
          value={formatCurrency(pendingCents)}
          icon={Clock}
          alert={pendingCents > 0}
          href={href({ situacao: situacao === "a-pagar" ? "" : "a-pagar" })}
          active={situacao === "a-pagar"}
        />
      </StatGrid>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={href({ situacao: "" })} className={chip(!situacao)}>Todas</Link>
        <Link href={href({ situacao: "pagas" })} className={chip(situacao === "pagas")}>Pagas</Link>
        <Link href={href({ situacao: "a-pagar" })} className={chip(situacao === "a-pagar")}>A pagar</Link>
        <span className="mx-1 h-5 w-px bg-border" />
        <Link href={href({ categoria: "" })} className={chip(!categoryId)}>Todas as categorias</Link>
        {categories.map((c) => (
          <Link key={c.id} href={href({ categoria: c.id })} className={chip(categoryId === c.id)}>
            <span className="size-2 rounded-full" style={{ backgroundColor: c.color }} />
            {c.name}
          </Link>
        ))}
      </div>

      <ExpensesTable
        items={items}
        defaultDate={isCurrentMonth ? today : `${monthKey}-01`}
        options={{
          categories: categories.map((c) => ({ id: c.id, name: c.name, color: c.color })),
          companies: companies.map((c) => ({ id: c.id, name: c.nomeFantasia || c.razaoSocial })),
          projects: projects.map((p) => ({ id: p.id, name: p.name, companyId: p.companyId })),
        }}
      />
    </div>
  );
}

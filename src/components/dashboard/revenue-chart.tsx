import { ArrowRight, ChartNoAxesColumnIncreasing } from "lucide-react";
import Link from "next/link";

import type { AdminDashboardData } from "@/lib/queries/dashboard";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format";

export function RevenueChart({ finance }: { finance: NonNullable<AdminDashboardData["finance"]> }) {
  const months = finance.revenueByMonth;
  const peak = Math.max(1, ...months.map((month) => month.cents));
  const balances = [
    {
      label: "Vencidas",
      cents: finance.overdueCents,
      count: finance.overdueCount,
      href: "/admin/financeiro?carteira=vencidas",
    },
    {
      label: "A vencer",
      cents: finance.upcomingCents,
      count: finance.upcomingCount,
      href: "/admin/financeiro?carteira=a-vencer",
    },
  ];

  return (
    <section
      aria-labelledby="dashboard-financeiro"
      className="overflow-hidden rounded-xl border border-border bg-card shadow-xs"
    >
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div className="flex flex-col gap-3.5 border-b border-border bg-primary/[0.035] p-4 sm:p-5 lg:border-r lg:border-b-0">
          <h2
            id="dashboard-financeiro"
            className="flex items-center gap-2 text-lg font-semibold tracking-tight"
          >
            <ChartNoAxesColumnIncreasing aria-hidden="true" className="size-5 text-primary" />
            Financeiro
          </h2>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Recebido neste mês</p>
            <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">
              {formatCurrency(finance.receivedMonthCents)}
            </p>
          </div>
          <dl className="divide-y divide-border border-t border-border">
            {balances.map(({ label, cents, count, href }) => (
              <div key={href} className="flex items-center justify-between gap-3 py-2">
                <dt className="flex items-baseline gap-2 text-sm">
                  <Link
                    href={href}
                    className="font-medium underline-offset-4 hover:text-primary hover:underline"
                  >
                    {label}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {count} {count === 1 ? "cobrança" : "cobranças"}
                  </span>
                </dt>
                <dd
                  className={cn(
                    "text-sm font-semibold tabular-nums",
                    label === "Vencidas" && count > 0 && "text-destructive",
                  )}
                >
                  {formatCurrency(cents)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <figure className="min-w-0 p-4 sm:p-5">
          <figcaption className="mb-3 text-sm font-semibold">
            Recebimentos dos últimos 6 meses
          </figcaption>
          <ol className="grid grid-cols-[2.3rem_minmax(1rem,1fr)_max-content] gap-x-2.5 gap-y-2.5">
            {months.map((month, index) => (
              <li key={month.key} className="col-span-full grid grid-cols-subgrid items-center text-xs">
                <time dateTime={month.key} className="font-medium text-muted-foreground capitalize">
                  {month.label}
                </time>
                <span aria-hidden="true" className="h-2 rounded-sm bg-muted">
                  <span
                    className={cn(
                      "block h-full rounded-sm",
                      index === months.length - 1 ? "bg-primary" : "bg-primary/45",
                    )}
                    style={{ width: (100 * month.cents) / peak + "%" }}
                  />
                </span>
                <span className="min-w-20 text-right font-medium tabular-nums">
                  {formatCurrency(month.cents)}
                </span>
              </li>
            ))}
          </ol>
          <Link
            href="/admin/financeiro"
            className="mt-4 inline-flex items-center gap-1.5 rounded-sm text-xs font-semibold text-primary underline-offset-4 hover:underline"
          >
            Abrir financeiro
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </figure>
      </div>
    </section>
  );
}

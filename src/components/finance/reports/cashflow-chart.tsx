"use client";

import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useState } from "react";

import type { ReportMonth } from "@/lib/queries/finance-report";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format";

/** Série 1 (azul) e 2 (laranja) da paleta categórica validada (claro/escuro). */
const RECEIVED = "bg-[#2a78d6] dark:bg-[#3987e5]";
const EXPENSE = "bg-[#eb6834] dark:bg-[#d95926]";

function monthLabel(key: string, pattern: string): string {
  return format(parseISO(`${key}-01`), pattern, { locale: ptBR });
}

/** Valor "redondo" acima do máximo para a escala (1, 2, 2,5, 5 × 10ⁿ). */
function niceMax(value: number): number {
  if (value <= 0) return 100_00;
  const exp = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * exp >= value)!;
  return step * exp;
}

function compact(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(cents / 100);
}

/** Recebido × despesas por mês (barras agrupadas, escala única). */
export function CashflowChart({ months }: { months: ReportMonth[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...months.flatMap((m) => [m.receivedCents, m.expenseCents])));
  const ticks = [max, max / 2, 0];
  const active = hover !== null ? months[hover] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", RECEIVED)} /> Recebido
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", EXPENSE)} /> Despesas
        </span>
        <span className="ml-auto h-4 tabular-nums" aria-live="polite">
          {active && (
            <>
              <span className="font-medium text-foreground">
                {monthLabel(active.key, "MMM/yyyy")}
              </span>
              {" · "}Recebido {formatCurrency(active.receivedCents)} · Despesas{" "}
              {formatCurrency(active.expenseCents)} · Resultado{" "}
              <span
                className={cn(
                  "font-medium",
                  active.receivedCents - active.expenseCents < 0
                    ? "text-red-700 dark:text-red-300"
                    : "text-foreground",
                )}
              >
                {formatCurrency(active.receivedCents - active.expenseCents)}
              </span>
            </>
          )}
        </span>
      </div>

      <div className="flex gap-2">
        <div className="flex h-48 flex-col justify-between pb-5 text-right text-[0.65rem] text-muted-foreground tabular-nums">
          {ticks.map((t) => (
            <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {compact(t)}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {/* Grade recessiva */}
          <div className="pointer-events-none absolute inset-x-0 top-0 bottom-5 flex flex-col justify-between">
            {ticks.map((t) => (
              <div key={t} className="border-t border-border/60" />
            ))}
          </div>
          <div className="relative flex h-48 items-stretch">
            {months.map((m, i) => (
              <div
                key={m.key}
                className={cn(
                  "flex flex-1 cursor-default flex-col items-center rounded-md transition-colors",
                  hover === i && "bg-foreground/[0.04]",
                )}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                aria-label={`${monthLabel(m.key, "MMMM yyyy")}: recebido ${formatCurrency(m.receivedCents)}, despesas ${formatCurrency(m.expenseCents)}`}
              >
                <div className="flex w-full flex-1 items-end justify-center gap-0.5 px-[12%]">
                  <div
                    className={cn("w-full max-w-4 rounded-t-[4px]", RECEIVED)}
                    style={{ height: `${(m.receivedCents / max) * 100}%` }}
                  />
                  <div
                    className={cn("w-full max-w-4 rounded-t-[4px]", EXPENSE)}
                    style={{ height: `${(m.expenseCents / max) * 100}%` }}
                  />
                </div>
                <span className="h-5 pt-1 text-[0.65rem] text-muted-foreground capitalize">
                  {monthLabel(m.key, "MMM")}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

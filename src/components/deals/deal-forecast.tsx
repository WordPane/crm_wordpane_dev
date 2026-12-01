import { TrendingUp } from "lucide-react";

import type { ForecastBucket } from "@/lib/queries/deals";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format";

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function bucketLabel(key: string, index: number): string {
  if (key === "atrasadas") return "Previsão vencida";
  if (key === "sem_data") return "Sem previsão";
  const month = MONTHS[Number(key.slice(5, 7)) - 1] ?? key;
  return index === 1 ? `Este mês (${month})` : month[0].toUpperCase() + month.slice(1);
}

/**
 * Previsão de vendas: quanto deve fechar em cada mês, ponderado pela
 * chance de cada etapa (valor × %), a partir da data prevista.
 */
export function DealForecast({ buckets }: { buckets: ForecastBucket[] }) {
  if (buckets.every((b) => b.count === 0)) return null;
  return (
    <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <TrendingUp className="size-4 text-primary" />
          Previsão de vendas
        </h2>
        <p className="text-xs text-muted-foreground">
          Valor ponderado pela chance de cada etapa · pela data prevista de fechamento
        </p>
      </header>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {buckets.map((b, index) => {
          const late = b.key === "atrasadas" && b.count > 0;
          return (
            <div
              key={b.key}
              className={cn(
                "rounded-lg bg-foreground/[0.03] p-3 ring-1 ring-foreground/5",
                late && "bg-destructive/5 ring-destructive/20",
              )}
            >
              <p
                className={cn(
                  "text-xs text-muted-foreground",
                  late && "font-medium text-destructive",
                )}
              >
                {bucketLabel(b.key, index)}
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums">
                {formatCurrency(b.weightedValueCents)}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {b.count} {b.count === 1 ? "oportunidade" : "oportunidades"} ·{" "}
                {formatCurrency(b.valueCents)}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

import { ArrowRight, CalendarDays, CalendarClock, PhoneCall } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import type { SalesTodayItem } from "@/lib/queries/meetings";
import { cn } from "@/lib/utils";
import { businessToday, formatDate, formatDateTime } from "@/lib/utils/format";

function Appointment({ item }: { item: SalesTodayItem }) {
  const Icon = item.kind === "meeting" ? CalendarClock : PhoneCall;
  const sameDay = formatDate(item.at) === formatDate(businessToday());
  return (
    <li className="border-b border-border/75 last:border-0">
      <Link href={item.href} className="flex items-center gap-3 rounded-sm py-3 hover:text-primary">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{item.title}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{item.subtitle}</span>
        </span>
        <span className="shrink-0 text-right">
          <time dateTime={item.at.toISOString()} className="block text-xs font-semibold tabular-nums">
            {sameDay ? formatDateTime(item.at).slice(-5) : formatDate(item.at)}
          </time>
          <span
            className={cn(
              "mt-0.5 block text-xs text-muted-foreground",
              item.overdue && "text-destructive",
            )}
          >
            {item.overdue ? "Em atraso" : item.kind === "meeting" ? "Reunião" : "Retorno"}
          </span>
        </span>
      </Link>
    </li>
  );
}

export function SalesToday({ items }: { items: SalesTodayItem[] }) {
  const day = formatDate(businessToday());
  const today = items.filter((item) => formatDate(item.at) === day);
  const backlog = items.filter((item) => formatDate(item.at) !== day).reverse();
  const agenda = [...today, ...backlog];
  return (
    <section
      aria-labelledby="dashboard-agenda"
      className="min-w-0 rounded-xl border border-border bg-card px-4 py-5 shadow-xs sm:px-5"
    >
      <h2 id="dashboard-agenda" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <CalendarDays className="size-5 text-primary" aria-hidden="true" />
        Minha agenda comercial
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Reuniões de hoje e retornos pendentes.
      </p>
      {agenda.length ? (
        <div className="mt-2">
          <ul>
            {agenda.slice(0, 4).map((item) => (
              <Appointment key={item.kind + item.id} item={item} />
            ))}
          </ul>
          {agenda.length > 4 && (
            <details className="border-t border-border pt-2">
              <summary className="cursor-pointer py-1 text-xs font-semibold text-primary">
                Mais compromissos ({agenda.length - 4})
              </summary>
              <ul>
                {agenda.slice(4).map((item) => (
                  <Appointment key={item.kind + item.id} item={item} />
                ))}
              </ul>
            </details>
          )}
        </div>
      ) : (
        <EmptyState icon={CalendarDays}>
          <p className="text-sm text-muted-foreground">Sua agenda comercial está livre por hoje.</p>
        </EmptyState>
      )}
      <div className="mt-2 border-t border-border pt-2.5">
        <Link
          href={"/admin/agenda?view=dia&data=" + businessToday()}
          className="inline-flex items-center gap-1.5 rounded-sm py-1 text-xs font-semibold text-primary underline-offset-4 hover:underline"
        >
          Abrir agenda do dia
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

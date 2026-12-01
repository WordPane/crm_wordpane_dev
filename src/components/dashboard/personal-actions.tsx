import Link from "next/link";
import { ArrowRight, ListChecks } from "lucide-react";

import type { PersonalAction } from "@/lib/queries/personal-actions";
import { cn } from "@/lib/utils";
import { businessToday, formatDate } from "@/lib/utils/format";

export function PersonalActions({ items, meetingsWithoutActions, overdueQuotes }: {
  items: PersonalAction[];
  meetingsWithoutActions: number | null;
  overdueQuotes: number | null;
}) {
  const today = businessToday();
  function row(item: PersonalAction) {
    const late = item.dueDate < today;
    const quote = item.kind === "quote-followup";
    return (
      <li key={item.kind + item.id} className="border-t border-border/70">
        <Link href={item.href} className="grid items-center gap-x-4 gap-y-1 rounded-sm py-3 hover:text-primary sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <span className="min-w-0">
            <strong className="block text-sm font-semibold wrap-anywhere">{item.title}</strong>
            <span className="block text-xs text-muted-foreground wrap-anywhere">{item.context}</span>
          </span>
          <span className={cn("text-xs tabular-nums", late || item.nearExpiry ? "text-destructive" : "text-muted-foreground")}>
            {item.nearExpiry && "Verificar validade · "}{late ? "Em atraso desde " : "Prazo "}<time dateTime={item.dueDate}>{formatDate(item.dueDate)}</time>
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
            {quote ? "Registrar retorno" : "Ver ação"}<ArrowRight aria-hidden className="size-3.5" />
          </span>
        </Link>
      </li>
    );
  }
  return (
    <section aria-labelledby="dashboard-acoes" className="min-w-0 rounded-xl border border-border bg-card px-4 py-5 shadow-xs sm:px-5">
      <h2 id="dashboard-acoes" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <ListChecks aria-hidden className="size-5 text-primary" />Precisa da minha ação
      </h2>
      <dl className="my-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {meetingsWithoutActions !== null && <div className="flex gap-1"><dt>Reuniões comerciais encerradas sem próxima ação</dt><dd className="font-semibold text-foreground">{meetingsWithoutActions}</dd></div>}
        {overdueQuotes !== null && <div className="flex gap-1"><dt>Orçamentos com retorno atrasado</dt><dd className="font-semibold text-foreground">{overdueQuotes}</dd></div>}
      </dl>
      {items.length ? <ul>{items.slice(0, 5).map(row)}</ul>
        : <p className="text-sm text-muted-foreground">Nenhuma ação de reunião ou retorno de orçamento vence até hoje.</p>}
      {items.length > 5 && <details className="border-t border-border/70">
        <summary className="cursor-pointer py-2 text-xs font-semibold text-primary">Ver mais {items.length - 5}</summary>
        <ul>{items.slice(5).map(row)}</ul>
      </details>}
    </section>
  );
}

import { addDays, format, startOfMonth, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { CalendarMonth } from "@/components/calendar/calendar-month";
import { Button } from "@/components/ui/button";
import type { CalendarEvent } from "@/lib/queries/calendar.types";
import type { TaskListItem } from "@/lib/queries/tasks";
import { isTaskCompleted } from "@/lib/tasks/completion";
import { isOverdue } from "@/lib/utils/format";

/** Calendário mensal das tarefas filtradas (por prazo). */
export function TaskCalendar({
  items,
  mine = false,
  month,
  prevHref,
  nextHref,
  todayHref,
}: {
  items: TaskListItem[];
  mine?: boolean;
  /** Primeiro dia do mês exibido. */
  month: Date;
  prevHref: string;
  nextHref: string;
  todayHref: string;
}) {
  const gridStart = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const from = format(gridStart, "yyyy-MM-dd");
  const to = format(addDays(gridStart, 41), "yyyy-MM-dd");

  const events: CalendarEvent[] = items
    .filter((t) => t.dueDate && t.dueDate >= from && t.dueDate <= to)
    .map((t) => {
      const done = isTaskCompleted(t);
      return {
        id: t.id,
        date: t.dueDate!,
        type: "task",
        title: t.title,
        subtitle: `${t.projectName} · ${t.companyName}`,
        href: `/admin/tarefas/${t.id}`,
        done,
        overdue: !done && isOverdue(t.dueDate),
        priority: t.priority,
        statusName: t.status?.name,
        statusColor: t.status?.color,
      };
    });
  const withoutDate = items.filter((t) => !t.dueDate).length;
  const rawLabel = format(month, "MMMM 'de' yyyy", { locale: ptBR });
  const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" render={<Link href={prevHref} />} aria-label="Mês anterior">
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon-sm" render={<Link href={nextHref} />} aria-label="Próximo mês">
            <ChevronRight />
          </Button>
          <Button variant="ghost" size="sm" render={<Link href={todayHref} />}>
            Hoje
          </Button>
          <h2 className="ml-2 text-lg font-semibold">{label}</h2>
        </div>
        {withoutDate > 0 && (
          <p className="text-xs text-muted-foreground">
            {withoutDate} {withoutDate === 1 ? "tarefa sem prazo não aparece" : "tarefas sem prazo não aparecem"} no calendário.
          </p>
        )}
      </div>
      <CalendarMonth
        events={events}
        reference={month}
        filtersQuery={mine ? "tipo=minhas-tarefas" : "tipo=task"}
        basePath="/admin/agenda"
      />
    </div>
  );
}

import { CalendarDays, Columns3, List } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type TaskView = "lista" | "quadro" | "calendario";

const VIEWS: { value: TaskView; label: string; icon: typeof List }[] = [
  { value: "lista", label: "Lista", icon: List },
  { value: "quadro", label: "Quadro", icon: Columns3 },
  { value: "calendario", label: "Calendário", icon: CalendarDays },
];

/** Alternador de visão da página de tarefas (preserva os filtros na URL). */
export function TaskViewTabs({
  view,
  hrefs,
}: {
  view: TaskView;
  hrefs: Record<TaskView, string>;
}) {
  return (
    <nav
      aria-label="Visualização"
      className="flex w-fit items-center rounded-lg p-0.5 ring-1 ring-border"
    >
      {VIEWS.map(({ value, label, icon: Icon }) => (
        <Link
          key={value}
          href={hrefs[value]}
          aria-current={view === value ? "page" : undefined}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm transition-colors",
            view === value
              ? "bg-secondary font-medium text-secondary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

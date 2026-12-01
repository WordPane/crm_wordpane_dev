import { ArrowRight, CheckCheck, ChevronRight, ClipboardList, Headset, ListTodo } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DemandQueueItem, TaskQueueItem } from "@/lib/queries/dashboard";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/utils/format";

function WorkRow({
  href,
  title,
  context,
  deadline,
  late,
}: {
  href: string;
  title: string;
  context: string;
  deadline: string;
  late: boolean;
}) {
  return (
    <li className="border-b border-border/75 last:border-0">
      <Link
        href={href}
        className="group grid grid-cols-[2px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1 py-3 sm:flex hover:text-primary focus-visible:outline-ring"
      >
        <span
          className={cn("row-span-2 h-full w-0.5 shrink-0 rounded-full sm:h-8", late ? "bg-destructive/70" : "bg-border")}
        />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-semibold sm:line-clamp-1">{title}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{context}</span>
        </span>
        <span
          className={cn(
            "col-start-2 shrink-0 text-xs tabular-nums sm:max-w-[42%] sm:text-right",
            late ? "font-medium text-destructive" : "text-muted-foreground",
          )}
        >
          {deadline}
        </span>
        <ChevronRight
          aria-hidden="true"
          className="hidden size-3.5 shrink-0 text-muted-foreground sm:block"
        />
      </Link>
    </li>
  );
}

function QueueLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-sm py-1 text-xs font-semibold text-primary underline-offset-4 hover:underline"
    >
      {children}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

export function DashboardPriorities({
  demands,
  tasks,
  showDemands = true,
  showTasks = true,
}: {
  demands: DemandQueueItem[];
  tasks: TaskQueueItem[];
  showDemands?: boolean;
  showTasks?: boolean;
}) {
  return (
    <section
      aria-labelledby="dashboard-prioridades"
      className="min-w-0 rounded-xl border border-border bg-card px-4 py-5 shadow-xs sm:px-5"
    >
      <h2
        id="dashboard-prioridades"
        className="flex items-center gap-2 text-lg font-semibold tracking-tight"
      >
        <ListTodo aria-hidden="true" className="size-5 text-primary" />
        Prioridades
      </h2>
      <Tabs
        defaultValue={!showDemands || (showTasks && !demands.length && tasks.length) ? "entregas" : "atendimento"}
        className="mt-4 gap-1"
      >
        <TabsList aria-label="Tipo de prioridade">
          {showDemands && (<TabsTrigger value="atendimento" className="px-3">
            <Headset aria-hidden="true" />
            Atendimento
          </TabsTrigger>)}
          {showTasks && (<TabsTrigger value="entregas" className="px-3">
            <ClipboardList aria-hidden="true" />
            Entregas
          </TabsTrigger>)}
        </TabsList>
        {showDemands && (<TabsContent value="atendimento">
          {demands.length > 0 ? (
            <ul>
              {demands.map((demand) => (
                <WorkRow
                  key={demand.id}
                  href={demand.href}
                  title={demand.title}
                  context={demand.companyName}
                  late={demand.overdue}
                  deadline={
                    (demand.overdue ? "SLA vencido · " : "Responder até ") +
                    formatDateTime(demand.responseDue).replace(/\/\d{4}/, "")
                  }
                />
              ))}
            </ul>
          ) : (
            <EmptyState icon={CheckCheck}>
              <p className="text-sm text-muted-foreground">
                Nenhuma demanda aguarda a primeira resposta.
              </p>
            </EmptyState>
          )}
          <div className="border-t border-border pt-2.5">
            <QueueLink href="/admin/demandas?fila=primeira-resposta">Ver fila de atendimento</QueueLink>
          </div>
        </TabsContent>)}
        {showTasks && (<TabsContent value="entregas">
          {tasks.length > 0 ? (
            <ul>
              {tasks.map((task) => (
                <WorkRow
                  key={task.id}
                  href={task.href}
                  title={task.title}
                  context={task.projectName}
                  late={task.daysLeft < 0}
                  deadline={
                    task.daysLeft === 0
                      ? "Vence hoje"
                      : (task.daysLeft < 0 ? "Vencida em " : "Prazo em ") + formatDate(task.dueDate)
                  }
                />
              ))}
            </ul>
          ) : (
            <EmptyState icon={CheckCheck}>
              <p className="text-sm text-muted-foreground">
                Nenhuma tarefa em aberto com prazo definido.
              </p>
            </EmptyState>
          )}
          <div className="border-t border-border pt-2.5">
            <QueueLink href="/admin/tarefas">Ver todas as tarefas</QueueLink>
          </div>
        </TabsContent>)}
      </Tabs>
    </section>
  );
}

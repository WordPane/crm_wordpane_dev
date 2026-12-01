import { companyPageScope } from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import { addMonths, format, parseISO, subMonths } from "date-fns";
import type { Metadata } from "next";
import { CalendarClock, CalendarDays, ListChecks, TriangleAlert } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SavedViews } from "@/components/tasks/saved-views";
import { TaskFilters } from "@/components/tasks/task-filters";
import { TaskBoard } from "@/components/tasks/task-board";
import { TaskCalendar } from "@/components/tasks/task-calendar";
import { TaskViewTabs, type TaskView } from "@/components/tasks/task-view-tabs";
import { TasksTable } from "@/components/tasks/tasks-table";
import { ExportCsvButton } from "@/components/reports/export-csv-button";
import { StatCard, StatGrid } from "@/components/stat-card";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/access/permissions";
import { listProjects } from "@/lib/queries/projects";
import {
  getTaskSummary,
  listActiveTaskStatuses,
  listTasks,
  type TaskDueFilter,
  type TaskListFilters,
} from "@/lib/queries/tasks";
import { listCurrentUserSavedViews } from "@/lib/queries/saved-views";
import { getRunningTimer } from "@/lib/queries/time";
import { businessToday } from "@/lib/utils/format";
import { exportTasksCsv } from "@/server/actions/reports";
import { priorities } from "@/lib/validations/project";
import type { Task } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Tarefas" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    status?: string | string[];
    prioridade?: string | string[];
    projeto?: string | string[];
    vencimento?: string | string[];
    concluidas?: string | string[];
    responsavel?: string | string[];
    visao?: string | string[];
    mes?: string | string[];
  }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "tarefas");

  const params = await searchParams;
  const search = first(params.q);
  const statusId = first(params.status);
  const priorityParam = first(params.prioridade);
  const projectId = first(params.projeto);
  const dueParam = first(params.vencimento);
  const ownerParam = first(params.responsavel);
  const assigneeFilter = ownerParam === "minhas" || ownerParam === "sem" ? ownerParam : "";
  const showDone = first(params.concluidas) === "sim";
  const viewParam = first(params.visao);
  const view: TaskView =
    viewParam === "quadro" || viewParam === "calendario" ? viewParam : "lista";
  const monthParam = first(params.mes);
  const month = /^\d{4}-\d{2}$/.test(monthParam)
    ? parseISO(`${monthParam}-01`)
    : parseISO(`${businessToday().slice(0, 7)}-01`);
  const priority = (priorities as readonly string[]).includes(priorityParam)
    ? (priorityParam as Task["priority"])
    : "";
  const due: TaskDueFilter | "" = (
    ["semana", "mes", "vencidas"] as const
  ).includes(dueParam as TaskDueFilter)
    ? (dueParam as TaskDueFilter)
    : "";

  const filters: TaskListFilters = {
    search,
    statusId,
    priority: priority || undefined,
    projectId,
    hideCompleted: !showDone,
    due: due || undefined,
    mine: assigneeFilter === "minhas",
    unassigned: assigneeFilter === "sem",
  };
  const [items, statuses, projects, summary, savedViews, runningTimer] =
    await Promise.all([
      listTasks(user, filters),
      listActiveTaskStatuses(user),
      listProjects(user),
      getTaskSummary(user, filters),
      listCurrentUserSavedViews("tarefas"),
      getRunningTimer(user),
    ]);

  /** Monta a URL da listagem preservando os filtros atuais e trocando `overrides`. */
  function tasksHref(overrides: Record<string, string>): string {
    const current: Record<string, string> = {
      q: search,
      responsavel: assigneeFilter,
      status: statusId,
      prioridade: priority,
      projeto: projectId,
      vencimento: due,
      concluidas: showDone ? "sim" : "",
      visao: view === "lista" ? "" : view,
      mes: view === "calendario" && monthParam ? monthParam : "",
    };
    const p = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...current, ...overrides })) {
      if (value) p.set(key, value);
    }
    const qs = p.toString();
    return qs ? `/admin/tarefas?${qs}` : "/admin/tarefas";
  }

  const summaryCards = [
    {
      label: "Em aberto",
      value: summary.open,
      icon: ListChecks,
      href: tasksHref({ vencimento: "", concluidas: "nao" }),
      active: !due && !showDone,
    },
    {
      label: "Vencem esta semana",
      value: summary.dueThisWeek,
      icon: CalendarClock,
      href: tasksHref({ vencimento: due === "semana" ? "" : "semana" }),
      active: due === "semana",
    },
    {
      label: "Vencem este mês",
      value: summary.dueThisMonth,
      icon: CalendarDays,
      href: tasksHref({ vencimento: due === "mes" ? "" : "mes" }),
      active: due === "mes",
    },
    {
      label: "Vencidas",
      value: summary.overdue,
      icon: TriangleAlert,
      alert: summary.overdue > 0,
      href: tasksHref({ vencimento: due === "vencidas" ? "" : "vencidas" }),
      active: due === "vencidas",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tarefas"
        description={
          <>
            {items.length}{" "}
            {items.length === 1 ? "tarefa encontrada" : "tarefas encontradas"}
          </>
        }
        actions={
          <ExportCsvButton
            filename="tarefas.csv"
            action={exportTasksCsv.bind(null, filters)}
            label="Exportar CSV"
          />
        }
      />

      <StatGrid>
        {summaryCards.map((card) => (
          <StatCard key={card.label} {...card} keepScroll />
        ))}
      </StatGrid>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <SavedViews entity="tarefas" views={savedViews} />
        <TaskViewTabs
          view={view}
          hrefs={{
            lista: tasksHref({ visao: "", mes: "" }),
            quadro: tasksHref({ visao: "quadro", mes: "" }),
            calendario: tasksHref({ visao: "calendario" }),
          }}
        />
      </div>

      <TaskFilters
        search={search}
        statusId={statusId}
        priority={priority}
        projectId={projectId}
        due={due}
        showDone={showDone}
        assigneeFilter={assigneeFilter}
        statuses={statuses}
        projects={projects.map((p) => ({ id: p.id, name: p.name }))}
      />

      {view === "calendario" ? (
        <TaskCalendar
          mine={filters.mine}
          items={items}
          month={month}
          prevHref={tasksHref({ mes: format(subMonths(month, 1), "yyyy-MM") })}
          nextHref={tasksHref({ mes: format(addMonths(month, 1), "yyyy-MM") })}
          todayHref={tasksHref({ mes: "" })}
        />
      ) : view === "quadro" && (statuses.length > 0 || items.length > 0) ? (
        <TaskBoard
          items={items}
          hideCompleted={!showDone || Boolean(due)}
          statusFilter={statusId}
          statuses={statuses}
          running={
            runningTimer?.taskId
              ? {
                  taskId: runningTimer.taskId,
                  startedAt: runningTimer.startedAt.toISOString(),
                }
              : null
          }
        />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={ListChecks}>
            <p className="font-medium">Nenhuma tarefa encontrada</p>
            <p className="text-sm text-muted-foreground">
              {assigneeFilter || search || statusId || priority || projectId || due || !showDone
                ? "Ajuste os filtros para ver mais resultados."
                : "As tarefas criadas nos projetos aparecem aqui."}
            </p>
          </EmptyState>
        </Card>
      ) : (
        <TasksTable
          canOpenProjects={hasTeamModule(user, "projetos")}
          clientIds={await companyPageScope(user)}
          items={items}
          statuses={statuses}
        />
      )}
    </div>
  );
}

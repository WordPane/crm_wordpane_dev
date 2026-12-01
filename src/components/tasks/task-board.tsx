"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CalendarClock, Clock, ListChecks, ShieldAlert, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { PriorityChip, StatusColorChip } from "@/components/chips";
import { TaskTimerButton } from "@/components/time/task-timer-button";
import type { StatusInfo } from "@/lib/queries/projects";
import type { TaskListItem } from "@/lib/queries/tasks";
import { isTaskCompleted } from "@/lib/tasks/completion";
import { cn } from "@/lib/utils";
import { formatDate, isOverdue } from "@/lib/utils/format";
import { formatMinutes } from "@/lib/validations/time";
import { updateTaskStatus } from "@/server/actions/tasks";

const NO_STATUS = "__sem_status__";

/** Quadro de tarefas por status: arraste para mudar o status. */
export function TaskBoard({
  items,
  hideCompleted,
  statusFilter,
  statuses,
  running,
}: {
  items: TaskListItem[];
  hideCompleted: boolean;
  statusFilter: string;
  statuses: StatusInfo[];
  /** Cronômetro da pessoa: tarefa e início (ISO). */
  running: { taskId: string; startedAt: string } | null;
}) {
  const router = useRouter();
  const [active, setActive] = useState<TaskListItem | null>(null);
  const [, startTransition] = useTransition();
  const [optimistic, applyMove] = useOptimistic(
    items,
    (state, move: { taskId: string; status: StatusInfo; completedAt: Date | null }) => {
      if ((hideCompleted && move.status.isFinal) || (statusFilter && statusFilter !== move.status.id)) {
        return state.filter((task) => task.id !== move.taskId);
      }
      return state.map((task) => task.id === move.taskId
        ? { ...task, status: move.status, completedAt: move.completedAt }
        : task);
    },
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const columns = [
    ...statuses.map((status) => ({
      id: status.id,
      status,
      items: optimistic.filter((t) => t.status?.id === status.id),
    })),
  ];
  const withoutStatus = optimistic.filter(
    (t) => !t.status || !statuses.some((s) => s.id === t.status!.id),
  );
  if (withoutStatus.length > 0) {
    columns.unshift({
      id: NO_STATUS,
      status: { id: NO_STATUS, name: "Sem status", color: "#94a3b8", isFinal: false },
      items: withoutStatus,
    });
  }

  function move(taskId: string, statusId: string) {
    const status = statuses.find((s) => s.id === statusId);
    if (!status) return;
    startTransition(async () => {
      applyMove({ taskId, status, completedAt: status.isFinal ? new Date() : null });
      const result = await updateTaskStatus(taskId, statusId);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(status.isFinal ? "Tarefa concluída." : `Movida para ${status.name}.`);
      router.refresh();
    });
  }

  function handleDragStart(event: DragStartEvent) {
    setActive(optimistic.find((t) => t.id === event.active.id) ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActive(null);
    const overId = event.over?.id;
    if (typeof overId !== "string" || overId === NO_STATUS) return;
    const task = optimistic.find((t) => t.id === event.active.id);
    if (!task || task.status?.id === overId) return;
    move(task.id, overId);
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActive(null)}
    >
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3">
        {columns.map((column) => (
          <Column key={column.id} id={column.id} status={column.status} count={column.items.length}>
            {column.items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-xs text-muted-foreground">
                Arraste uma tarefa para cá.
              </p>
            ) : (
              column.items.map((task) => (
                <DraggableCard
                  key={task.id}
                  task={task}
                  runningStartedAt={running?.taskId === task.id ? running.startedAt : null}
                />
              ))
            )}
          </Column>
        ))}
      </div>
      <DragOverlay>
        {active ? <CardBody task={active} runningStartedAt={null} dragging /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  id,
  status,
  count,
  children,
}: {
  id: string;
  status: StatusInfo;
  count: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: id === NO_STATUS });
  return (
    <section
      ref={setNodeRef}
      className={cn(
        "flex w-72 shrink-0 flex-col gap-2 rounded-xl p-2 ring-1 transition-colors",
        isOver ? "bg-primary/5 ring-primary/40" : "bg-foreground/[0.03] ring-foreground/5",
      )}
    >
      <header className="flex items-center justify-between gap-2 px-1 pt-1">
        <StatusColorChip name={status.name} color={status.color} />
        <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      </header>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

function DraggableCard({
  task,
  runningStartedAt,
}: {
  task: TaskListItem;
  runningStartedAt: string | null;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: task.id });
  return (
    <div
      ref={setNodeRef}
      style={
        transform
          ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
          : undefined
      }
      {...listeners}
      {...attributes}
      className={cn("cursor-grab active:cursor-grabbing", isDragging && "opacity-40")}
    >
      <CardBody task={task} runningStartedAt={runningStartedAt} />
    </div>
  );
}

function CardBody({
  task,
  runningStartedAt,
  dragging,
}: {
  task: TaskListItem;
  runningStartedAt: string | null;
  dragging?: boolean;
}) {
  const done = isTaskCompleted(task);
  const overdue = !done && isOverdue(task.dueDate);
  return (
    <article
      className={cn(
        "space-y-2 rounded-lg bg-card p-3 shadow-xs ring-1 ring-foreground/10 transition-shadow hover:ring-foreground/20 dark:bg-background dark:shadow-none",
        dragging && "shadow-xl ring-primary/40",
        runningStartedAt && "ring-primary/50",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/admin/tarefas/${task.id}`}
            className={cn(
              "line-clamp-2 text-sm font-medium hover:text-primary",
              done && "text-muted-foreground line-through",
            )}
          >
            {task.title}
          </Link>
          <p className="truncate text-xs text-muted-foreground">
            {task.projectName} · {task.companyName}
          </p>
        </div>
        {!done && <TaskTimerButton taskId={task.id} runningStartedAt={runningStartedAt} size="icon-xs" />}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <PriorityChip priority={task.priority} />
        {task.blockedByCount > 0 && (
          <span
            className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300"
            title={`${task.blockedByCount} dependência(s) pendente(s)`}
          >
            <ShieldAlert className="size-3.5" />
            Bloqueada
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {task.dueDate && (
          <span
            className={cn(
              "inline-flex items-center gap-1",
              overdue && "font-medium text-red-700 dark:text-red-300",
            )}
          >
            <CalendarClock className="size-3.5" />
            {formatDate(task.dueDate)}
          </span>
        )}
        {task.checklistTotal > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums" title="Subtarefas">
            <ListChecks className="size-3.5" />
            {task.checklistDone}/{task.checklistTotal}
          </span>
        )}
        {task.trackedMinutes > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums" title="Horas registradas">
            <Clock className="size-3.5" />
            {formatMinutes(task.trackedMinutes)}
          </span>
        )}
        {task.assignees.length > 0 && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <UserRound className="size-3.5" />
            <span className="min-w-0 wrap-anywhere">{task.assignees.map((person) => person.name).join(", ")}</span>
          </span>
        )}
      </div>
    </article>
  );
}

"use client";

import { RelatedRecordLink } from "@/components/related-record-link";

import { ListChecks, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PriorityChip, StatusColorChip } from "@/components/chips";
import { TaskBulkActions } from "@/components/tasks/task-bulk-actions";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { StatusInfo } from "@/lib/queries/projects";
import type { TaskListItem } from "@/lib/queries/tasks";
import { isTaskCompleted } from "@/lib/tasks/completion";
import { formatDate, isOverdue } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/validations/time";

import styles from "./tasks-table.module.css";

export function TasksTable({
  items,
  statuses,
  canOpenProjects,
  clientIds,
}: {
  canOpenProjects: boolean;
  clientIds: string[] | null;
  items: TaskListItem[];
  statuses: StatusInfo[];
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const selectedTasks = items.filter((task) => selected.has(task.id));
  const selectedIds = selectedTasks.map((task) => task.id);
  const allSelected = items.length > 0 && selectedIds.length === items.length;
  const someSelected = selectedIds.length > 0 && !allSelected;

  function toggleAll() {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((t) => t.id)));
    }
  }

  function toggle(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  return (
    <div className="space-y-3">
      <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
        <Checkbox checked={allSelected} indeterminate={someSelected} onCheckedChange={toggleAll} />
        Selecionar todas
      </label>
      <TaskBulkActions
        selectedIds={selectedIds}
        statuses={statuses}
        key={selectedIds.join(",")}
        projectIds={[...new Set(selectedTasks.map((task) => task.projectId))]}
        onClear={() => setSelected(new Set())}
      />

      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Table responsive className={styles.table}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Tarefa</TableHead>
              <TableHead>Projeto</TableHead>
              <TableHead className={styles.company}>Empresa</TableHead>
              <TableHead className={styles.singleLine}>Status</TableHead>
              <TableHead className={styles.singleLine}>Prioridade</TableHead>
              <TableHead>Responsáveis</TableHead>
              <TableHead className={cn(styles.singleLine, "text-right")}>Horas</TableHead>
              <TableHead className={cn(styles.singleLine, "pr-4")}>Prazo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((t) => {
              const overdue = !isTaskCompleted(t) && isOverdue(t.dueDate);
              return (
                <TableRow key={t.id}>
                  <TableCell className="pl-4">
                    <Checkbox
                      className="mr-2 inline-flex align-middle"
                      checked={selected.has(t.id)}
                      aria-label={`Selecionar ${t.title}`}
                      onCheckedChange={() => toggle(t.id)}
                    />
                    <Link
                      href={`/admin/tarefas/${t.id}`}
                      className="font-medium text-foreground transition-colors hover:text-primary"
                    >
                      {t.title}
                    </Link>
                    {t.checklistTotal > 0 && (
                      <span
                        className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums"
                        title="Subtarefas concluídas"
                      >
                        <ListChecks className="size-3.5" />
                        {t.checklistDone}/{t.checklistTotal}
                      </span>
                    )}
                    {t.blockedByCount > 0 && (
                      <span
                        className="ml-2 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300"
                        title={`${t.blockedByCount} dependência(s) pendente(s)`}
                      >
                        <ShieldAlert className="size-3.5" />
                        Bloqueada
                      </span>
                    )}
                  </TableCell>
                  <TableCell label="Projeto">
                    <RelatedRecordLink enabled={canOpenProjects}
                      href={`/admin/projetos/${t.projectId}`}
                      className="text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {t.projectName}
                    </RelatedRecordLink>
                  </TableCell>
                  <TableCell label="Empresa" className={styles.company}>
                    <div className={styles.companyName} title={t.companyName}>
                      <RelatedRecordLink enabled={clientIds === null || clientIds.includes(t.companyId)}
                        href={`/admin/clientes/${t.companyId}`}
                        className="text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {t.companyName}
                      </RelatedRecordLink>
                    </div>
                  </TableCell>
                  <TableCell label="Status" className={styles.singleLine}>
                    {t.status ? (
                      <StatusColorChip
                        name={t.status.name}
                        color={t.status.color}
                      />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell label="Prioridade" className={styles.singleLine}>
                    <PriorityChip priority={t.priority} />
                  </TableCell>
                  <TableCell label="Responsáveis" className="text-muted-foreground">
                    {t.assignees.map((person) => person.name).join(", ") || "—"}
                  </TableCell>
                  <TableCell label="Horas" className={cn(styles.singleLine, "text-right text-muted-foreground tabular-nums")}>
                    {t.trackedMinutes > 0 ? formatMinutes(t.trackedMinutes) : "—"}
                  </TableCell>
                  <TableCell
                    label="Prazo"
                    className={cn(
                      styles.singleLine,
                      "pr-4 tabular-nums",
                      overdue
                        ? "font-medium text-red-700 dark:text-red-300"
                        : "text-muted-foreground",
                    )}
                  >
                    {formatDate(t.dueDate)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

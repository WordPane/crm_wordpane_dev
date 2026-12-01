"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { TaskAssigneeSelect } from "@/components/tasks/task-assignees";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { StatusInfo } from "@/lib/queries/projects";
import { bulkDeleteTasks, bulkUpdateTasks, getTaskAssigneeOptions } from "@/server/actions/tasks";

const KEEP = "__keep__";

type BulkAction =
  | { field: "statusId"; value: string }
  | { field: "visibleToClient"; value: boolean };

export function TaskBulkActions({
  selectedIds,
  statuses,
  projectIds,
  onClear,
}: {
  selectedIds: string[];
  statuses: StatusInfo[];
  projectIds: string[];
  onClear: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [action, setAction] = useState<BulkAction | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [options, setOptions] = useState<{ id: string; name: string }[] | null>(null);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);

  const count = selectedIds.length;
  if (count === 0) return null;

  function apply() {
    if (!action) return;
    startTransition(async () => {
      const result = await bulkUpdateTasks({
        taskIds: selectedIds,
        ...(action.field === "statusId" && { statusId: action.value }),
        ...(action.field === "visibleToClient" && {
          visibleToClient: action.value,
        }),
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${count} ${count === 1 ? "tarefa atualizada" : "tarefas atualizadas"}.`);
      setAction(null);
      onClear();
      router.refresh();
    });
  }

  function openAssignees() {
    startTransition(async () => {
      const result = await getTaskAssigneeOptions(projectIds);
      if ("error" in result) { toast.error(result.error); return; }
      setAssigneeIds([]);
      setOptions(result.options);
    });
  }

  function replaceAssignees() {
    startTransition(async () => {
      const result = await bulkUpdateTasks({ taskIds: selectedIds, assigneeIds });
      if ("error" in result) { toast.error(result.error); return; }
      toast.success("Responsáveis atualizados.");
      setOptions(null);
      onClear();
      router.refresh();
    });
  }

  function deleteSelected() {
    setDeleting(true);
    startTransition(async () => {
      const result = await bulkDeleteTasks({ taskIds: selectedIds });
      if ("error" in result) {
        toast.error(result.error);
        setDeleting(false);
        return;
      }
      toast.success(`${count} ${count === 1 ? "tarefa excluída" : "tarefas excluídas"}.`);
      setDeleting(false);
      onClear();
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-card dark:bg-white/[0.03] p-2 ring-1 ring-foreground/10">
      <span className="px-2 text-sm text-muted-foreground">
        {count} {count === 1 ? "selecionada" : "selecionadas"}
      </span>

      <Select
        value={action?.field === "statusId" ? action.value : KEEP}
        onValueChange={(value) =>
          setAction(value && value !== KEEP ? { field: "statusId", value } : null)
        }
      >
        <SelectTrigger className="w-44" aria-label="Alterar status">
          <SelectValue placeholder="Alterar status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={KEEP}>Alterar status</SelectItem>
          {statuses.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={openAssignees}>
        Alterar responsáveis
      </Button>
      {options && (
        <Dialog open onOpenChange={(open) => { if (!open) setOptions(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Alterar responsáveis</DialogTitle>
              <DialogDescription>
                A seleção substituirá os responsáveis de {count === 1 ? "uma tarefa" : `${count} tarefas`}.
                Deixe a lista vazia para remover todos.
              </DialogDescription>
            </DialogHeader>
            <TaskAssigneeSelect options={options} value={assigneeIds} onChange={setAssigneeIds} disabled={pending} />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOptions(null)}>Cancelar</Button>
              <Button type="button" onClick={replaceAssignees} disabled={pending}>Salvar responsáveis</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <Select
        value={
          action?.field === "visibleToClient"
            ? String(action.value)
            : KEEP
        }
        onValueChange={(value) =>
          setAction(
            value && value !== KEEP
              ? { field: "visibleToClient", value: value === "true" }
              : null,
          )
        }
      >
        <SelectTrigger className="w-48" aria-label="Alterar visibilidade">
          <SelectValue placeholder="Alterar visibilidade" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={KEEP}>Alterar visibilidade</SelectItem>
          <SelectItem value="true">Visível ao cliente</SelectItem>
          <SelectItem value="false">Oculta do cliente</SelectItem>
        </SelectContent>
      </Select>

      <Button
        size="sm"
        disabled={!action || pending}
        onClick={apply}
      >
        {pending && <Loader2 className="animate-spin" />}
        Aplicar
      </Button>

      <Button
        variant="destructive"
        size="sm"
        disabled={pending || deleting}
        onClick={deleteSelected}
      >
        {deleting && <Loader2 className="animate-spin" />}
        <Trash2 className="size-4" />
        Excluir
      </Button>

      <Button
        variant="ghost"
        size="sm"
        disabled={pending || deleting}
        onClick={onClear}
      >
        Limpar
      </Button>
    </div>
  );
}

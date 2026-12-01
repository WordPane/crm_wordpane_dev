"use client";

import { Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TaskChecklistItem } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { isOverdue } from "@/lib/utils/format";
import {
  addChecklistItem,
  deleteChecklistItem,
  toggleChecklistItem,
  updateChecklistItem,
} from "@/server/actions/tasks";

const NOBODY = "__none__";

type TeamUser = { id: string; name: string };

function OwnerSelect({
  value,
  onChange,
  teamUsers,
  disabled,
  className,
}: {
  value: string | null;
  onChange: (id: string) => void;
  teamUsers: TeamUser[];
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select
      value={value ?? NOBODY}
      onValueChange={(v) => onChange(!v || v === NOBODY ? "" : v)}
      disabled={disabled}
    >
      <SelectTrigger size="sm" className={cn("w-36", className)} aria-label="Responsável">
        <SelectValue>
          {(v: string | null) =>
            !v || v === NOBODY ? (
              <span className="text-muted-foreground">Sem responsável</span>
            ) : (
              (teamUsers.find((u) => u.id === v)?.name ?? "Responsável")
            )
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NOBODY}>Sem responsável</SelectItem>
        {teamUsers.map((u) => (
          <SelectItem key={u.id} value={u.id}>
            {u.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Subtarefas da tarefa: adicionar, marcar, atribuir responsável e prazo. */
export function TaskChecklist({
  taskId,
  items,
  teamUsers,
}: {
  taskId: string;
  items: TaskChecklistItem[];
  teamUsers: TeamUser[];
}) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [pending, startTransition] = useTransition();

  const done = items.filter((i) => i.done).length;
  const percent = items.length > 0 ? Math.round((done / items.length) * 100) : 0;

  function run(
    action: Promise<{ success: true; id?: string } | { error: string }>,
    onSuccess?: () => void,
  ) {
    startTransition(async () => {
      const result = await action;
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSuccess?.();
      router.refresh();
    });
  }

  function add() {
    if (!label.trim()) return;
    run(addChecklistItem(taskId, { label, ownerId, dueDate }), () => {
      setLabel("");
      setDueDate("");
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Progress value={percent} className="flex-1" />
        <span className="text-xs text-muted-foreground tabular-nums">
          {done}/{items.length}
        </span>
      </div>

      {items.length > 0 && (
        <ul className="space-y-1">
          {items.map((item) => {
            const late = !item.done && isOverdue(item.dueDate);
            return (
              <li
                key={item.id}
                className="group flex flex-wrap items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-muted/50"
              >
                <Checkbox
                  checked={item.done}
                  disabled={pending}
                  onCheckedChange={() => run(toggleChecklistItem(item.id))}
                  aria-label={item.label}
                />
                <span
                  className={cn(
                    "min-w-40 flex-1 text-sm",
                    item.done && "text-muted-foreground line-through",
                  )}
                >
                  {item.label}
                </span>
                <OwnerSelect
                  value={item.ownerId}
                  teamUsers={teamUsers}
                  disabled={pending}
                  onChange={(id) => run(updateChecklistItem(item.id, { ownerId: id }))}
                />
                <Input
                  type="date"
                  value={item.dueDate ?? ""}
                  disabled={pending}
                  onChange={(e) =>
                    run(updateChecklistItem(item.id, { dueDate: e.target.value }))
                  }
                  className={cn(
                    "h-7 w-36 text-xs",
                    late && "text-red-700 dark:text-red-300",
                  )}
                  aria-label={`Prazo de ${item.label}`}
                />
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="sm:opacity-0 sm:group-hover:opacity-100"
                  aria-label={`Remover ${item.label}`}
                  disabled={pending}
                  onClick={() => run(deleteChecklistItem(item.id))}
                >
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Nova subtarefa..."
          aria-label="Nova subtarefa"
          className="min-w-40 flex-1"
        />
        <OwnerSelect value={ownerId || null} teamUsers={teamUsers} onChange={setOwnerId} />
        <Input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="h-7 w-36 text-xs"
          aria-label="Prazo da nova subtarefa"
        />
        <Button
          variant="outline"
          size="sm"
          disabled={!label.trim() || pending}
          onClick={add}
        >
          {pending ? <Loader2 className="animate-spin" /> : <Plus />}
          Adicionar
        </Button>
      </div>
    </div>
  );
}

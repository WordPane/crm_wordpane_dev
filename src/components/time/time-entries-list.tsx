"use client";

import { CircleDollarSign, Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { TimeEntryItem } from "@/lib/queries/time";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils/format";
import { formatMinutes } from "@/lib/validations/time";
import { deleteTimeEntry, toggleTimeEntryBillable } from "@/server/actions/time";

/** Lançamentos de horas, com seleção opcional (cobrança) e ações. */
export function TimeEntriesList({
  entries,
  currentUserId,
  isSuperAdmin,
  showTask = false,
  selected,
  onToggleSelect,
}: {
  entries: TimeEntryItem[];
  currentUserId: string;
  isSuperAdmin: boolean;
  showTask?: boolean;
  /** Seleção para cobrança (só faturáveis ainda não cobradas). */
  selected?: Set<string>;
  onToggleSelect?: (id: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ success: true } | { error: string }>) {
    startTransition(async () => {
      const result = await action();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  if (entries.length === 0) {
    return (
      <p className="py-4 text-center text-sm text-muted-foreground">
        Nenhuma hora registrada ainda.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border/70">
      {entries.map((e) => {
        const canEdit = isSuperAdmin || e.userId === currentUserId;
        const running = !e.endedAt;
        const billed = Boolean(e.chargeId);
        const selectable = onToggleSelect && e.billable && !billed && !running;
        return (
          <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            {onToggleSelect && (
              <Checkbox
                checked={selected?.has(e.id) ?? false}
                disabled={!selectable}
                onCheckedChange={() => onToggleSelect(e.id)}
                aria-label="Selecionar para cobrança"
              />
            )}
            <span className="w-20 shrink-0 text-muted-foreground tabular-nums">
              {formatDate(e.startedAt)}
            </span>
            <span
              className={cn(
                "w-14 shrink-0 font-semibold tabular-nums",
                running && "text-primary",
              )}
            >
              {running ? "rodando" : formatMinutes(e.minutes)}
            </span>
            <span className="min-w-0 flex-1">
              {showTask && e.taskId && (
                <Link
                  href={`/admin/tarefas/${e.taskId}`}
                  className="mr-1.5 font-medium hover:text-primary"
                >
                  {e.taskTitle}
                </Link>
              )}
              <span className="text-muted-foreground">
                {e.note || (showTask && e.taskId ? "" : "—")}
              </span>
            </span>
            <span className="text-xs text-muted-foreground">{e.userName}</span>
            {billed ? (
              <span
                className="chip border-emerald-400/30 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300"
                title="Incluída em uma cobrança"
              >
                <CircleDollarSign className="size-3" />
                Cobrada
              </span>
            ) : (
              <button
                type="button"
                disabled={!canEdit || pending || running}
                onClick={() => run(() => toggleTimeEntryBillable(e.id))}
                className={cn(
                  "chip transition-opacity disabled:cursor-default",
                  e.billable
                    ? "border-sky-400/30 bg-sky-400/10 text-sky-700 dark:text-sky-300"
                    : "border-border bg-muted text-muted-foreground",
                  canEdit && !running && "hover:opacity-80",
                )}
                title={canEdit ? "Clique para alternar" : undefined}
              >
                {e.billable ? "Faturável" : "Não faturável"}
              </button>
            )}
            {canEdit && !billed && !running ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Excluir lançamento"
                disabled={pending}
                onClick={() => run(() => deleteTimeEntry(e.id))}
              >
                {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
              </Button>
            ) : (
              <span className="w-6" />
            )}
          </li>
        );
      })}
    </ul>
  );
}

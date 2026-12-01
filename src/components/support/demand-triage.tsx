"use client";

import { ArrowRightLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConvertDemandDialog } from "@/components/demands/demand-list";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Demand } from "@/lib/db/schema";
import { demandStatusLabels, demandStatuses } from "@/lib/validations/demand";
import { assignDemand, updateDemandStatus } from "@/server/actions/demands";

type Option = { id: string; name: string };

/** Status + conversão em tarefa, na lateral da demanda. */
export function DemandTriage({
  demand,
  projects,
  milestones,
  teamUsers,
  assignees,
  canTasks,
}: {
  demand: Pick<Demand, "id" | "title" | "projectId" | "status" | "taskId" | "assigneeId">;
  projects: Option[];
  milestones: (Option & { projectId: string })[];
  teamUsers: Option[];
  assignees: Option[];
  canTasks: boolean;
}) {
  const router = useRouter();
  const [converting, setConverting] = useState(false);
  const [pending, startTransition] = useTransition();

  function changeStatus(status: Demand["status"]) {
    if (status === demand.status) return;
    startTransition(async () => {
      const result = await updateDemandStatus(demand.id, status);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Status atualizado. O cliente foi avisado.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">Status</p>
        <Select
          value={demand.status}
          disabled={pending}
          onValueChange={(v) => changeStatus(v as Demand["status"])}
        >
          <SelectTrigger className="w-full" aria-label="Status da demanda">
            <SelectValue>
              {(v: string | null) =>
                v ? demandStatusLabels[v as Demand["status"]] : ""
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {demandStatuses.map((s) => (
              <SelectItem key={s} value={s}>
                {demandStatusLabels[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">Responsável</p>
        <Select value={demand.assigneeId || "none"} disabled={pending} onValueChange={(value) => {
          startTransition(async () => {
            const result = await assignDemand(demand.id, value === "none" ? null : value);
            if ("error" in result) toast.error(result.error);
            else { toast.success("Responsável atualizado."); router.refresh(); }
          });
        }}>
          <SelectTrigger className="w-full" aria-label="Responsável pela demanda">
            <SelectValue>{(value) => assignees.find((u) => u.id === value)?.name ?? (value === "none" ? "Sem responsável" : "Sem acesso à empresa")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sem responsável</SelectItem>
            {assignees.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {canTasks && (demand.taskId ? (
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          render={<Link href={`/admin/tarefas/${demand.taskId}`} />}
        >
          <ExternalLink />
          Ver tarefa vinculada
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          disabled={pending}
          onClick={() => setConverting(true)}
        >
          <ArrowRightLeft />
          Converter em tarefa
        </Button>
      ))}
      {converting && (
        <ConvertDemandDialog
          demand={demand}
          projects={projects}
          milestones={milestones}
          teamUsers={teamUsers}
          open={converting}
          onOpenChange={setConverting}
        />
      )}
    </div>
  );
}

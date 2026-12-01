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
import { updateDemandStatus } from "@/server/actions/demands";

type Option = { id: string; name: string };

/** Status + conversão em tarefa, na lateral da demanda. */
export function DemandTriage({
  demand,
  projects,
  milestones,
  teamUsers,
}: {
  demand: Pick<Demand, "id" | "title" | "projectId" | "status" | "taskId">;
  projects: Option[];
  milestones: (Option & { projectId: string })[];
  teamUsers: Option[];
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
      {demand.taskId ? (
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
      )}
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

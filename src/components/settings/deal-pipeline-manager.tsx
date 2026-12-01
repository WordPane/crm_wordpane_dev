"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { DEAL_STAGE_LIST, StatusList } from "@/components/settings/status-manager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_PIPELINE_ID, type DealPipelineOption } from "@/lib/deals/pipelines";
import type { StatusWithUsage } from "@/lib/queries/settings";
import { createDealPipeline } from "@/server/actions/settings";

export function DealPipelineManager({ pipelines, stages }: {
  pipelines: DealPipelineOption[];
  stages: (StatusWithUsage & { pipelineId: string })[];
}) {
  const [selected, setSelected] = useState(DEFAULT_PIPELINE_ID);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const current = pipelines.find(pipeline => pipeline.id === selected) ?? pipelines[0];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1.5 text-sm font-medium">
          Funil de vendas
          <select className="h-9 rounded-lg border border-input bg-background px-2" value={current?.id ?? ""}
            onChange={event => setSelected(event.target.value)}>
            {pipelines.map(pipeline => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}
          </select>
        </label>
        <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
          event.preventDefault();
          startTransition(async () => {
            const result = await createDealPipeline(name);
            if ("error" in result) { toast.error(result.error); return; }
            if (result.id) setSelected(result.id);
            setName("");
            router.refresh();
          });
        }}>
          <label className="grid gap-1.5 text-sm font-medium">
            Nome do novo funil
            <Input value={name} required maxLength={80} onChange={event => setName(event.target.value)} />
          </label>
          <Button type="submit" disabled={pending || !name.trim()}>Criar funil</Button>
        </form>
      </div>
      {current && <StatusList key={current.id} pipelineId={current.id} config={DEAL_STAGE_LIST}
        statuses={stages.filter(stage => stage.pipelineId === current.id)} />}
    </div>
  );
}

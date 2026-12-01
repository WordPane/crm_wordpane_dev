"use client";

import { Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { TaskAssigneeSelect } from "@/components/tasks/task-assignees";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { MeetingItem, MeetingActionItem } from "@/lib/queries/meetings";
import { formatDateTime } from "@/lib/utils/format";
import type { MeetingActionInput } from "@/lib/validations/deal";
import { saveMeetingAction, setMeetingOutcome } from "@/server/actions/meetings";

type Draft = MeetingActionInput & { id: string };

export function MeetingActionDialog({ meeting, action, options, onClose }: {
  meeting: MeetingItem;
  action?: MeetingActionItem;
  options: { id: string; name: string }[];
  onClose: () => void;
}) {
  const concluding = meeting.status === "agendada";
  const router = useRouter();
  const [outcome, setOutcome] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  function newDraft(): Draft {
    return { id: crypto.randomUUID(), title: "", dueDate: "", assigneeIds:
      meeting.ownerId && options.some(p => p.id === meeting.ownerId) ? [meeting.ownerId] : [] };
  }
  const [actions, setActions] = useState<Draft[]>(() => action ? [{
    id: action.id, title: action.title, dueDate: action.dueDate, assigneeIds: action.assignees.map(p => p.id),
  }] : concluding ? [] : [newDraft()]);
  function update(id: string, patch: Partial<MeetingActionInput>) {
    setActions(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row));
  }
  function submit() {
    setError("");
    startTransition(async () => {
      const result = concluding ? await setMeetingOutcome(meeting.id, { status: "realizada", outcome, actions })
        : await saveMeetingAction(meeting.id, actions[0].id, action?.revision ?? null, actions[0]);
      if ("error" in result) { setError(result.error); return; }
      toast.success(concluding ? "Resultado registrado." : "Próxima ação salva.");
      onClose();
      router.refresh();
    });
  }
  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent className="max-h-[92vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{concluding ? "Como foi a reunião?" : action ? "Editar próxima ação" : "Adicionar próxima ação"}</DialogTitle>
        <DialogDescription>{meeting.title} · {formatDateTime(meeting.startsAt)}</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); submit(); }}>
        {concluding && <div className="space-y-1.5">
          <Label htmlFor="mt-outcome">Resumo da reunião</Label>
          <Textarea id="mt-outcome" rows={3} maxLength={5000} value={outcome} onChange={e => setOutcome(e.target.value)} />
        </div>}
        {actions.map((row, index) => <fieldset key={row.id} disabled={pending} className="min-w-0 space-y-3 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={'acao-titulo-' + row.id}>Próxima ação{actions.length > 1 ? ' ' + (index + 1) : ''}</Label>
            {concluding && <Button type="button" variant="ghost" size="icon-xs" aria-label={'Remover ação ' + (index + 1)}
              onClick={() => setActions(rows => rows.filter(r => r.id !== row.id))}><X /></Button>}
          </div>
          <Input id={'acao-titulo-' + row.id} value={row.title} required maxLength={220} placeholder="Ex.: Enviar proposta"
            onChange={e => update(row.id, { title: e.target.value })} />
          <div className="space-y-1.5"><Label htmlFor={'acao-prazo-' + row.id}>Prazo</Label>
            <Input id={'acao-prazo-' + row.id} value={row.dueDate} type="date" required onChange={e => update(row.id, { dueDate: e.target.value })} />
          </div>
          <TaskAssigneeSelect options={options} assigned={action?.assignees} value={row.assigneeIds} onChange={assigneeIds => update(row.id, { assigneeIds })} />
        </fieldset>)}
        {concluding && <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setActions(rows => [...rows, newDraft()])}>
          <Plus /> Adicionar próxima ação
        </Button>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}{concluding ? "Marcar como realizada" : "Salvar ação"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

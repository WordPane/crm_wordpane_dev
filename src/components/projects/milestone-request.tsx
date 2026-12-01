"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ProjectRequestData } from "@/lib/queries/milestone-requests";
import { formatDate } from "@/lib/utils/format";
import { answerMilestoneRequest, requestMilestoneInput } from "@/server/actions/milestone-requests";

export function MilestoneRequestDialog({ milestone, contacts, onClose }: {
  milestone: { id: string; name: string }; contacts: ProjectRequestData["contacts"]; onClose: () => void;
}) {
  const router = useRouter();
  const [id] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Solicitar retorno do cliente</DialogTitle><DialogDescription>{milestone.name}</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={e => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        start(async () => {
          const result = await requestMilestoneInput({ ...data, milestoneId: milestone.id, id });
          if ("error" in result) { setError(result.error); return; }
          toast.success("Solicitação disponível no portal do cliente.");
          onClose(); router.refresh();
        });
      }}>
        <div className="space-y-1.5"><Label htmlFor="mr-instruction">O que o cliente precisa enviar ou aprovar?</Label>
          <Textarea id="mr-instruction" name="instruction" required maxLength={3000} /></div>
        <div className="space-y-1.5"><Label htmlFor="mr-person">Quem deve responder?</Label>
          <select id="mr-person" name="recipientId" defaultValue="" required className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
            <option value="" disabled>Selecione um usuário do portal</option>
            {contacts.map(c => <option key={c.id} value={c.id}>{c.name} · {c.email}</option>)}
          </select>
          {!contacts.length && <p className="text-sm text-muted-foreground">Cadastre um usuário ativo do portal nesta empresa para enviar a solicitação.</p>}</div>
        <div className="space-y-1.5"><Label htmlFor="mr-due">Prazo de resposta</Label><Input id="mr-due" name="dueDate" type="date" required /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button variant="outline" type="button" disabled={pending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={pending || !contacts.length}>Enviar solicitação</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export function MilestoneRequestHistory({ rows, portal = false }: { rows: ProjectRequestData["history"]; portal?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return rows.map(r => <div key={r.id} id={'pedido-' + r.id} className="mt-2 min-w-0 space-y-1 rounded-lg border bg-background p-3 text-sm">
    <div className="text-xs text-muted-foreground">{r.closedAt ? "Solicitação encerrada" : "Solicitação ao cliente"} · {r.recipient ?? "Contato removido"} · até {formatDate(r.dueDate)}</div>
    <p className="whitespace-pre-wrap wrap-anywhere">{r.instruction}</p>
    {r.response && <div className="mt-2 border-l-2 border-primary/40 pl-2"><strong>Resposta do cliente</strong><p className="whitespace-pre-wrap wrap-anywhere">{r.response}</p></div>}
    {portal && !r.response && !r.closedAt && <form className="space-y-2 pt-1" onSubmit={e => {
      e.preventDefault();
      const response = String(new FormData(e.currentTarget).get("response") ?? "");
      start(async () => {
        const result = await answerMilestoneRequest(r.id, response);
        if ("error" in result) { toast.error(result.error); return; }
        toast.success("Resposta enviada à equipe."); router.refresh();
      });
    }}>
      <Label htmlFor={'resposta-' + r.id}>Sua resposta</Label>
      <Textarea id={'resposta-' + r.id} name="response" required maxLength={5000} />
      <Button type="submit" disabled={pending} size="sm">Enviar resposta</Button>
    </form>}
  </div>);
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { recordQuoteFollowup } from "@/server/actions/quote-followups";

export function QuoteFollowupForm({ quoteId, previousId, dueDate, today }: {
  quoteId: string; previousId: string | null; dueDate: string; today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [entryId, setEntryId] = useState("");
  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const id = entryId || crypto.randomUUID();
    setEntryId(id);
    setError("");
    start(async () => {
      const result = await recordQuoteFollowup({ quoteId, previousId, entryId: id, dueDate: values.get("dueDate"), note: values.get("note") });
      if ("error" in result) { setError(result.error); return; }
      form.reset();
      setEntryId("");
      toast.success("Retorno comercial registrado.");
      router.refresh();
    });
  }}>
    <div className="space-y-1.5"><Label htmlFor="quote-return-note">Registro da conversa (opcional)</Label>
      <Textarea id="quote-return-note" name="note" maxLength={3000} rows={2} /></div>
    <div className="space-y-1.5"><Label htmlFor="quote-return-date">Próximo retorno</Label>
      <Input className="max-w-44" id="quote-return-date" name="dueDate" type="date" min={today} defaultValue={dueDate < today ? today : dueDate} required /></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={pending}>{pending ? "Salvando…" : "Registrar retorno"}</Button>
  </form>;
}

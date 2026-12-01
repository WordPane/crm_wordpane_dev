"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const QUICK_REASONS = [
  "Preço acima do orçamento",
  "Fechou com concorrente",
  "Sem resposta do contato",
  "Projeto adiado",
  "Não era o perfil",
];

/** Pede o motivo antes de mover a oportunidade para uma etapa de perda. */
export function DealLostDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Retorna mensagem de erro ou null. */
  onConfirm: (reason: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    if (!reason.trim()) {
      setError("Informe o motivo da perda.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await onConfirm(reason.trim());
      if (result) {
        setError(result);
        return;
      }
      setReason("");
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Por que a venda foi perdida?</DialogTitle>
          <DialogDescription>
            Registrar o motivo ajuda a entender onde o funil está vazando.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2">
          {QUICK_REASONS.map((r) => (
            <Button
              key={r}
              type="button"
              size="xs"
              variant={reason === r ? "secondary" : "outline"}
              onClick={() => setReason(r)}
            >
              {r}
            </Button>
          ))}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="lost-reason">Motivo</Label>
          <Textarea
            id="lost-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="button" disabled={pending} onClick={submit}>
            {pending && <Loader2 className="animate-spin" />}
            Marcar como perdida
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

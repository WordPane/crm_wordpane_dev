"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { saveAutoCloseDays } from "@/server/actions/support";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function DemandCloseSettings({ days }: { days: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="mb-6 space-y-3 rounded-xl border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const value = Number(new FormData(e.currentTarget).get("days"));
        startTransition(async () => {
          const result = await saveAutoCloseDays(value);
          if ("error" in result) toast.error(result.error);
          else toast.success("Prazo atualizado.");
        });
      }}
    >
      <h2 className="font-semibold">Fechamento automático das demandas</h2>
      <p className="text-sm text-muted-foreground">
        Após a conclusão, o cliente recebe um aviso com pelo menos 24 horas para
        responder. Use 0 para desativar.
      </p>
      <Label htmlFor="close-days">Dias após a conclusão</Label>
      <div className="flex gap-2">
        <Input
          id="close-days"
          name="days"
          className="max-w-28"
          type="number"
          min="0"
          max="90"
          required
          defaultValue={days}
        />
        <Button type="submit" disabled={pending}>
          Salvar prazo
        </Button>
      </div>
    </form>
  );
}

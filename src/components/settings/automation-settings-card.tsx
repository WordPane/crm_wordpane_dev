"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AutomationSettings } from "@/lib/validations/automations";
import { saveAutomationSettings } from "@/server/actions/automation-settings";

const days = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

export function AutomationSettingsCard({ settings }: { settings: AutomationSettings }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  return <Card>
    <CardHeader><CardTitle>Regras de acompanhamento</CardTitle></CardHeader>
    <CardContent>
      <form className="space-y-5" onSubmit={event => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(event.currentTarget));
        setError("");
        startTransition(async () => {
          const result = await saveAutomationSettings(values);
          if ("error" in result) {
            setError(result.error);
            return;
          }
          toast.success("Configurações de automação salvas.");
          router.refresh();
        });
      }}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="quote-days">Retorno comercial (dias úteis)</Label>
            <Input id="quote-days" name="quoteDays" type="number" min={1} max={30} required defaultValue={settings.quoteDays} />
            <p className="text-xs text-muted-foreground">Prazo inicial após o envio. A validade da proposta pode antecipá-lo. Datas combinadas manualmente têm prioridade.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="billing-weekday">Dia do aviso de horas a faturar</Label>
            <select id="billing-weekday" name="billingWeekday" defaultValue={settings.billingWeekday}
              className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm">
              {days.map((day, index) => <option key={day} value={index}>{day}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">Uma prévia por semana para a equipe com lançamentos pendentes na carteira.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance-threshold">Saldo de manutenção para avisar</Label>
            <Input id="maintenance-threshold" name="maintenanceThreshold" type="number" min={0} max={100}
              required defaultValue={settings.maintenanceThreshold} />
            <p className="text-xs text-muted-foreground">Avisa quando a categoria chega a este saldo ou fica abaixo dele. Use zero para avisar só quando esgotar.</p>
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={pending}>{pending ? "Salvando…" : "Salvar regras"}</Button>
      </form>
    </CardContent>
  </Card>;
}

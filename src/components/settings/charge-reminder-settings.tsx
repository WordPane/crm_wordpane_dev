"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { ChargeReminderSettings } from "@/lib/finance/reminder-settings";
import { updateChargeReminderSettings } from "@/server/actions/expenses";

function NumberField({
  value,
  onChange,
  min,
  max,
  label,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Input
      type="number"
      min={min}
      max={max}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || 0)))}
      className="h-8 w-16 text-center"
      aria-label={label}
    />
  );
}

/** Regras dos lembretes automáticos de cobrança enviados ao cliente. */
export function ChargeReminderSettingsCard({
  settings,
}: {
  settings: ChargeReminderSettings;
}) {
  const router = useRouter();
  const [values, setValues] = useState(settings);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof ChargeReminderSettings>(k: K, v: ChargeReminderSettings[K]) =>
    setValues((cur) => ({ ...cur, [k]: v }));
  const off = !values.enabled;

  function save() {
    startTransition(async () => {
      const result = await updateChargeReminderSettings(values);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Lembretes salvos.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lembretes de cobrança</CardTitle>
        <CardDescription>
          E-mail e aviso no portal para o cliente, com o link de pagamento. Enviados
          uma vez por dia pela rotina agendada de lembretes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <label className="flex items-center gap-2 font-medium">
          <Checkbox checked={values.enabled} onCheckedChange={(v) => set("enabled", v === true)} />
          Enviar lembretes automáticos
        </label>

        <div className="space-y-3 border-l-2 border-border pl-4">
          <div className="flex flex-wrap items-center gap-2">
            <span>Avisar</span>
            <NumberField
              value={values.beforeDays}
              onChange={(n) => set("beforeDays", n)}
              min={0}
              max={30}
              label="Dias antes do vencimento"
              disabled={off}
            />
            <span>dias antes do vencimento</span>
            <span className="text-xs text-muted-foreground">(0 = não avisa)</span>
          </div>
          <label className="flex items-center gap-2">
            <Checkbox
              checked={values.onDueDate}
              disabled={off}
              onCheckedChange={(v) => set("onDueDate", v === true)}
            />
            Avisar no dia do vencimento
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span>Depois de vencida, cobrar a cada</span>
            <NumberField
              value={values.afterEveryDays}
              onChange={(n) => set("afterEveryDays", n)}
              min={1}
              max={30}
              label="Intervalo em dias depois do vencimento"
              disabled={off}
            />
            <span>dias, até</span>
            <NumberField
              value={values.afterMax}
              onChange={(n) => set("afterMax", n)}
              min={0}
              max={30}
              label="Máximo de lembretes depois do vencimento"
              disabled={off}
            />
            <span>vezes</span>
          </div>
        </div>

        <Button onClick={save} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          Salvar lembretes
        </Button>
      </CardContent>
    </Card>
  );
}

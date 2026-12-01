"use client";

import { Loader2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Charge } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/utils/format";
import {
  chargeBillingTypeLabels,
  chargeBillingTypes,
} from "@/lib/validations/finance";
import { parseCurrencyToCents } from "@/lib/validations/quote";
import { formatMinutes, minutesToValueCents } from "@/lib/validations/time";
import { createChargeFromTime } from "@/server/actions/time";

function centsToInput(cents: number | null): string {
  if (!cents) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function ChargeTimeButton({ projectId, projectName, hourlyRateCents, today, entries, fromFinance = false, onCharged }: {
  projectId: string;
  projectName: string;
  hourlyRateCents: number | null;
  today: string;
  entries: { id: string; minutes: number }[];
  fromFinance?: boolean;
  onCharged: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState(centsToInput(hourlyRateCents));
  const [description, setDescription] = useState("");
  const [billingType, setBillingType] = useState<Charge["billingType"]>("pix");
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selectedMinutes = entries.reduce((sum, e) => sum + e.minutes, 0);
  const rateCents = parseCurrencyToCents(rate);
  const valueCents =
    rateCents && rateCents > 0 ? minutesToValueCents(selectedMinutes, rateCents) : 0;

  function openDialog() {
    setError(null);
    setDescription(
      `Horas trabalhadas — ${projectName} (${formatMinutes(selectedMinutes)})`,
    );
    setOpen(true);
  }

  function submit() {
    setError(null);
    if (!dueDate) {
      setError("Informe a data de vencimento.");
      return;
    }
    startTransition(async () => {
      const result = await createChargeFromTime({
        projectId,
        fromFinance,
        entryIds: entries.map((e) => e.id),
        rate,
        description,
        billingType,
        dueDate,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setOpen(false);
      onCharged();
      toast.success("Cobrança criada e enviada ao Asaas.");
      router.refresh();
    });
  }

  return <>
            <Button size="sm" disabled={entries.length === 0} onClick={openDialog}>
              <Wallet />
              Gerar cobrança
              {entries.length > 0 && ` (${formatMinutes(selectedMinutes)})`}
            </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cobrar horas</DialogTitle>
            <DialogDescription>
              {entries.length} lançamento(s), {formatMinutes(selectedMinutes)}.
              A cobrança é criada no Asaas e o cliente é notificado. Se ela for
              cancelada, as horas voltam a ficar disponíveis.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cft-rate">Valor da hora (R$) *</Label>
              <Input
                id="cft-rate"
                inputMode="decimal"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder="150,00"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Total</Label>
              <p className="flex h-9 items-center text-lg font-extrabold text-primary tabular-nums">
                {formatCurrency(valueCents)}
              </p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cft-desc">Descrição *</Label>
              <Input
                id="cft-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Meio de pagamento *</Label>
              <Select
                value={billingType}
                onValueChange={(v) => setBillingType(v as Charge["billingType"])}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(value: string | null) => {
                      const t = chargeBillingTypes.find((t) => t === value);
                      return t ? chargeBillingTypeLabels[t] : "";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {chargeBillingTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {chargeBillingTypeLabels[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cft-due">Vencimento *</Label>
              <Input
                id="cft-due"
                type="date"
                min={today}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            O valor da hora fica salvo como padrão deste projeto.
          </p>

          {error && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              Voltar
            </Button>
            <Button type="button" disabled={pending || valueCents <= 0} onClick={submit}>
              {pending && <Loader2 className="animate-spin" />}
              Criar cobrança
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
  </>;
}

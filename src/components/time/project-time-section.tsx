"use client";

import { Loader2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { TimeEntriesList } from "@/components/time/time-entries-list";
import { TimeEntryForm } from "@/components/time/time-entry-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import type { ProjectTimeSummary, TimeEntryItem } from "@/lib/queries/time";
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

/** Aba "Horas" do projeto: totais, lançamentos e cobrança das horas. */
export function ProjectTimeSection({
  projectId,
  projectName,
  entries,
  summary,
  hourlyRateCents,
  tasks,
  today,
  currentUserId,
  isSuperAdmin,
  canBill,
}: {
  projectId: string;
  projectName: string;
  entries: TimeEntryItem[];
  summary: ProjectTimeSummary;
  hourlyRateCents: number | null;
  tasks: { id: string; title: string }[];
  today: string;
  currentUserId: string;
  isSuperAdmin: boolean;
  canBill: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState(centsToInput(hourlyRateCents));
  const [description, setDescription] = useState("");
  const [billingType, setBillingType] = useState<Charge["billingType"]>("pix");
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const unbilled = useMemo(
    () => entries.filter((e) => e.billable && e.endedAt && !e.chargeId),
    [entries],
  );
  // Seleção válida = só o que ainda está disponível (lista pode ter mudado)
  const validSelected = unbilled.filter((e) => selected.has(e.id));
  const selectedMinutes = validSelected.reduce((sum, e) => sum + e.minutes, 0);
  const rateCents = parseCurrencyToCents(rate);
  const valueCents =
    rateCents && rateCents > 0 ? minutesToValueCents(selectedMinutes, rateCents) : 0;

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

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
        entryIds: validSelected.map((e) => e.id),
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
      setSelected(new Set());
      toast.success("Cobrança criada e enviada ao Asaas.");
      router.refresh();
    });
  }

  const tiles = [
    { label: "Total registrado", value: formatMinutes(summary.totalMinutes) },
    { label: "Faturável", value: formatMinutes(summary.billableMinutes) },
    {
      label: "A cobrar",
      value: formatMinutes(summary.unbilledMinutes),
      hint:
        hourlyRateCents && summary.unbilledMinutes > 0
          ? formatCurrency(minutesToValueCents(summary.unbilledMinutes, hourlyRateCents))
          : undefined,
      accent: summary.unbilledMinutes > 0,
    },
    { label: "Já cobrado", value: formatMinutes(summary.billedMinutes) },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <p className="text-xs text-muted-foreground">{t.label}</p>
            <p className={`mt-1 text-2xl font-extrabold tabular-nums ${t.accent ? "text-primary" : ""}`}>
              {t.value}
            </p>
            {t.hint && <p className="text-xs text-muted-foreground">{t.hint}</p>}
          </div>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Lançar horas</CardTitle>
          <CardDescription>
            Use o cronômetro na tarefa ou lance o tempo aqui (ex.: 1:30, 45min, 1,5).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TimeEntryForm projectId={projectId} tasks={tasks} today={today} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Lançamentos</CardTitle>
            <CardDescription>
              Marque as horas faturáveis e gere a cobrança para o cliente.
            </CardDescription>
          </div>
          {canBill && <div className="flex items-center gap-2">
            {unbilled.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setSelected(
                    validSelected.length === unbilled.length
                      ? new Set()
                      : new Set(unbilled.map((e) => e.id)),
                  )
                }
              >
                {validSelected.length === unbilled.length
                  ? "Limpar seleção"
                  : "Selecionar a cobrar"}
              </Button>
            )}
            <Button size="sm" disabled={validSelected.length === 0} onClick={openDialog}>
              <Wallet />
              Gerar cobrança
              {validSelected.length > 0 && ` (${formatMinutes(selectedMinutes)})`}
            </Button>
          </div>}
        </CardHeader>
        <CardContent>
          <TimeEntriesList
            entries={entries}
            currentUserId={currentUserId}
            isSuperAdmin={isSuperAdmin}
            showTask
            selected={selected}
            onToggleSelect={canBill ? toggle : undefined}
          />
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cobrar horas</DialogTitle>
            <DialogDescription>
              {validSelected.length} lançamento(s), {formatMinutes(selectedMinutes)}.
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
    </div>
  );
}

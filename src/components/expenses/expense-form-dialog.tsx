"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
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
import { Textarea } from "@/components/ui/textarea";
import type { ExpenseFormValues } from "@/lib/validations/expense";
import { createExpense, updateExpense } from "@/server/actions/expenses";

const NONE = "__none__";

export type ExpenseOptions = {
  categories: { id: string; name: string; color: string }[];
  companies: { id: string; name: string }[];
  projects: { id: string; name: string; companyId: string }[];
};

function OptionSelect({
  label,
  value,
  onChange,
  options,
  empty,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; name: string; color?: string }[];
  empty: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value || NONE} onValueChange={(v) => onChange(!v || v === NONE ? "" : v)}>
        <SelectTrigger className="w-full">
          <SelectValue>
            {(v: string | null) =>
              !v || v === NONE ? (
                <span className="text-muted-foreground">{empty}</span>
              ) : (
                (options.find((o) => o.id === v)?.name ?? empty)
              )
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{empty}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.color && (
                <span className="size-2 rounded-full" style={{ backgroundColor: o.color }} />
              )}
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Lançar ou editar uma despesa. */
export function ExpenseFormDialog({
  open,
  onOpenChange,
  options,
  expenseId,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: ExpenseOptions;
  expenseId?: string;
  initial: ExpenseFormValues;
}) {
  const router = useRouter();
  const [values, setValues] = useState<ExpenseFormValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof ExpenseFormValues>(key: K, value: ExpenseFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const projects = values.companyId
    ? options.projects.filter((p) => p.companyId === values.companyId)
    : options.projects;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = expenseId
        ? await updateExpense(expenseId, values)
        : await createExpense(values);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast.success(expenseId ? "Despesa atualizada." : "Despesa lançada.");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{expenseId ? "Editar despesa" : "Nova despesa"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="exp-desc">Descrição *</Label>
            <Input
              id="exp-desc"
              autoFocus
              value={values.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Ex.: Hospedagem, licença do Figma, freelancer"
              maxLength={300}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="exp-amount">Valor (R$) *</Label>
              <Input
                id="exp-amount"
                inputMode="decimal"
                value={values.amount}
                onChange={(e) => set("amount", e.target.value)}
                placeholder="1.500,00"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-date">Data *</Label>
              <Input
                id="exp-date"
                type="date"
                value={values.date}
                onChange={(e) => set("date", e.target.value)}
                required
              />
            </div>
            <OptionSelect
              label="Categoria"
              value={values.categoryId ?? ""}
              onChange={(v) => set("categoryId", v)}
              options={options.categories}
              empty="Sem categoria"
            />
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={values.paid} onCheckedChange={(v) => set("paid", v === true)} />
                Já foi paga
              </label>
            </div>
            <OptionSelect
              label="Cliente (custo direto)"
              value={values.companyId ?? ""}
              onChange={(v) => setValues((cur) => ({ ...cur, companyId: v, projectId: "" }))}
              options={options.companies}
              empty="Nenhum"
            />
            <OptionSelect
              label="Projeto"
              value={values.projectId ?? ""}
              onChange={(v) => set("projectId", v)}
              options={projects}
              empty="Nenhum"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="exp-notes">Observações</Label>
            <Textarea
              id="exp-notes"
              rows={2}
              value={values.notes ?? ""}
              onChange={(e) => set("notes", e.target.value)}
              maxLength={2000}
            />
          </div>

          {error && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {expenseId ? "Salvar" : "Lançar despesa"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

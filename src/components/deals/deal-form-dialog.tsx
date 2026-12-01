"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, type Control } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";
import { maskPhone } from "@/lib/format";
import type { DealDetail, DealStageOption } from "@/lib/queries/deals";
import { cn } from "@/lib/utils";
import {
  dealFormSchema,
  dealSourceLabels,
  dealSources,
  emptyDealValues,
  type DealFormValues,
} from "@/lib/validations/deal";
import { createDeal, updateDeal } from "@/server/actions/deals";

export type Option = { id: string; name: string };

export type DealFormOptions = {
  stages: DealStageOption[];
  owners: Option[];
  companies: Option[];
  services: Option[];
};

const NONE = "__none__";

function centsToInput(cents: number): string {
  if (!cents) return "";
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Valores do formulário a partir de uma oportunidade existente. */
export function dealToFormValues(deal: DealDetail): DealFormValues {
  return {
    title: deal.title,
    contactName: deal.contactName,
    contactEmail: deal.contactEmail ?? "",
    contactPhone: deal.contactPhone ?? "",
    contactCompany: deal.contactCompany ?? "",
    contactPosition: deal.contactPosition ?? "",
    companyId: deal.companyId ?? "",
    stageId: deal.stageId ?? "",
    source: deal.source,
    value: centsToInput(deal.valueCents),
    recurring: deal.recurring,
    serviceId: deal.serviceId ?? "",
    ownerId: deal.ownerId ?? "",
    expectedCloseDate: deal.expectedCloseDate ?? "",
    nextContactAt: deal.nextContactAt
      ? new Date(deal.nextContactAt).toISOString()
      : "",
    notes: deal.notes ?? "",
  };
}

/** ISO → valor do <input type="datetime-local"> no fuso do navegador. */
function isoToLocalInput(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : format(d, "yyyy-MM-dd'T'HH:mm");
}

function Field({
  label,
  htmlFor,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** Select controlado com opção "nenhum" (valor vazio no formulário). */
function OptionSelect({
  control,
  name,
  options,
  emptyLabel,
  ariaLabel,
}: {
  control: Control<DealFormValues>;
  name: "companyId" | "serviceId" | "ownerId";
  options: Option[];
  emptyLabel: string;
  ariaLabel: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Select
          value={field.value || NONE}
          onValueChange={(v) => field.onChange(!v || v === NONE ? "" : v)}
        >
          <SelectTrigger className="w-full" aria-label={ariaLabel}>
            <SelectValue>
              {(value: string | null) =>
                !value || value === NONE
                  ? emptyLabel
                  : (options.find((o) => o.id === value)?.name ?? emptyLabel)
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{emptyLabel}</SelectItem>
            {options.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

export function DealFormDialog({
  open,
  onOpenChange,
  options,
  deal,
  defaultStageId,
  currentUserId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: DealFormOptions;
  /** Presente = edição. */
  deal?: DealDetail;
  defaultStageId?: string;
  currentUserId: string;
}) {
  const router = useRouter();
  const isEdit = !!deal;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const openStages = options.stages.filter((s) => !s.isFinal);

  const initial: DealFormValues = deal
    ? dealToFormValues(deal)
    : {
        ...emptyDealValues,
        stageId: defaultStageId ?? openStages[0]?.id ?? options.stages[0]?.id ?? "",
        ownerId: options.owners.some((o) => o.id === currentUserId)
          ? currentUserId
          : "",
      };

  const form = useForm<DealFormValues>({
    resolver: zodResolver(dealFormSchema),
    defaultValues: {
      ...initial,
      nextContactAt: isoToLocalInput(initial.nextContactAt),
    },
  });
  const { errors } = form.formState;

  function onSubmit(values: DealFormValues) {
    setError(null);
    // datetime-local (fuso do navegador) → ISO para o servidor
    const payload: DealFormValues = {
      ...values,
      nextContactAt: values.nextContactAt
        ? new Date(values.nextContactAt).toISOString()
        : "",
    };
    startTransition(async () => {
      const result = isEdit
        ? await updateDeal(deal.id, payload)
        : await createDeal(payload);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast.success(isEdit ? "Oportunidade atualizada." : "Oportunidade criada.");
      onOpenChange(false);
      if (!isEdit && result.id) router.push(`/admin/vendas/${result.id}`);
      else router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Editar oportunidade" : "Nova oportunidade"}
          </DialogTitle>
          <DialogDescription>
            Quem é o contato, o que está sendo negociado e quando falar de novo.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          <Field
            label="O que está sendo negociado *"
            htmlFor="df-title"
            error={errors.title?.message}
          >
            <Input
              id="df-title"
              placeholder="Ex.: Site institucional + plano de manutenção"
              aria-invalid={!!errors.title}
              {...form.register("title")}
            />
          </Field>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold">Contato</legend>
            <Field
              label="Nome *"
              htmlFor="df-contact"
              error={errors.contactName?.message}
            >
              <Input
                id="df-contact"
                aria-invalid={!!errors.contactName}
                {...form.register("contactName")}
              />
            </Field>
            <Field label="Empresa do contato" htmlFor="df-ccompany">
              <Input
                id="df-ccompany"
                placeholder="Se for pessoa jurídica"
                {...form.register("contactCompany")}
              />
            </Field>
            <Field
              label="WhatsApp / telefone"
              htmlFor="df-phone"
              error={errors.contactPhone?.message}
            >
              <Controller
                control={form.control}
                name="contactPhone"
                render={({ field }) => (
                  <Input
                    id="df-phone"
                    inputMode="tel"
                    placeholder="(00) 00000-0000"
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(maskPhone(e.target.value))}
                  />
                )}
              />
            </Field>
            <Field
              label="E-mail"
              htmlFor="df-email"
              error={errors.contactEmail?.message}
            >
              <Input
                id="df-email"
                type="email"
                aria-invalid={!!errors.contactEmail}
                {...form.register("contactEmail")}
              />
            </Field>
            <Field label="Cargo" htmlFor="df-position">
              <Input id="df-position" {...form.register("contactPosition")} />
            </Field>
            <Field label="Cliente já cadastrado">
              <OptionSelect
                control={form.control}
                name="companyId"
                options={options.companies}
                emptyLabel="Ainda não é cliente"
                ariaLabel="Cliente vinculado"
              />
            </Field>
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold">Negociação</legend>
            <Field label="Etapa *" error={errors.stageId?.message}>
              <Controller
                control={form.control}
                name="stageId"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => field.onChange(v ?? "")}
                  >
                    <SelectTrigger className="w-full" aria-label="Etapa">
                      <SelectValue>
                        {(value: string | null) =>
                          options.stages.find((s) => s.id === value)?.name ??
                          "Selecione"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {options.stages.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field label="Origem do lead">
              <Controller
                control={form.control}
                name="source"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => field.onChange(v ?? "outro")}
                  >
                    <SelectTrigger className="w-full" aria-label="Origem">
                      <SelectValue>
                        {(value: string | null) =>
                          dealSourceLabels[
                            (value ?? "outro") as DealFormValues["source"]
                          ]
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {dealSources.map((s) => (
                        <SelectItem key={s} value={s}>
                          {dealSourceLabels[s]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field
              label="Valor estimado (R$)"
              htmlFor="df-value"
              error={errors.value?.message}
            >
              <Input
                id="df-value"
                inputMode="decimal"
                placeholder="0,00"
                aria-invalid={!!errors.value}
                {...form.register("value")}
              />
              <Controller
                control={form.control}
                name="recurring"
                render={({ field }) => (
                  <label className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={(c) => field.onChange(!!c)}
                    />
                    Valor mensal (plano recorrente)
                  </label>
                )}
              />
            </Field>
            <Field label="Serviço de interesse">
              <OptionSelect
                control={form.control}
                name="serviceId"
                options={options.services}
                emptyLabel="Não definido"
                ariaLabel="Serviço de interesse"
              />
            </Field>
            <Field label="Responsável">
              <OptionSelect
                control={form.control}
                name="ownerId"
                options={options.owners}
                emptyLabel="Sem responsável"
                ariaLabel="Responsável"
              />
            </Field>
            <Field
              label="Previsão de fechamento"
              htmlFor="df-close"
              error={errors.expectedCloseDate?.message}
            >
              <Input
                id="df-close"
                type="date"
                {...form.register("expectedCloseDate")}
              />
            </Field>
            <Field
              label="Próximo contato"
              htmlFor="df-next"
              error={errors.nextContactAt?.message}
              className="sm:col-span-2"
            >
              <Input
                id="df-next"
                type="datetime-local"
                className="sm:w-64"
                {...form.register("nextContactAt")}
              />
            </Field>
          </fieldset>

          <Field label="Observações" htmlFor="df-notes">
            <Textarea
              id="df-notes"
              rows={3}
              placeholder="Contexto, dores do cliente, o que já foi conversado…"
              {...form.register("notes")}
            />
          </Field>

          {error && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {isEdit ? "Salvar alterações" : "Criar oportunidade"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

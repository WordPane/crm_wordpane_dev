"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch, type Control } from "react-hook-form";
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
import type { ContactOption } from "@/lib/queries/contacts";
import type { DealDetail, DealStageOption } from "@/lib/queries/deals";
import type { TagItem } from "@/lib/queries/tags";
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
  pipeline: Option;
  pipelines?: Option[];
  editingStages?: DealStageOption[];
  owners: Option[];
  companies: Option[];
  services: Option[];
  /** Contatos dos clientes (para escolher quando há cliente vinculado). */
  contacts: ContactOption[];
  tags: TagItem[];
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
    contactId: deal.contactId ?? "",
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
  onChange,
}: {
  control: Control<DealFormValues>;
  name: "companyId" | "serviceId" | "ownerId";
  options: Option[];
  emptyLabel: string;
  ariaLabel: string;
  /** Efeito extra ao trocar (ex.: limpar o contato ao trocar de cliente). */
  onChange?: (value: string) => void;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Select
          value={field.value || NONE}
          onValueChange={(v) => {
            const next = !v || v === NONE ? "" : v;
            field.onChange(next);
            onChange?.(next);
          }}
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
  const [pipelineId, setPipelineId] = useState(options.pipeline.id);
  const availableStages = options.editingStages ?? options.stages;
  const stages = availableStages.filter(stage => stage.pipelineId === pipelineId);
  const initialStage = stages.find(stage => !stage.isFinal)?.id ?? stages[0]?.id ?? "";
  const pipelines = options.pipelines ?? [options.pipeline];

  const initial: DealFormValues = deal
    ? { ...dealToFormValues(deal), stageId: deal.stageId ?? initialStage }
    : {
        ...emptyDealValues,
        stageId: defaultStageId ?? initialStage,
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
  const companyId = useWatch({ control: form.control, name: "companyId" });
  const companyContacts = options.contacts.filter((c) => c.companyId === companyId);

  /** Escolher um contato do cliente preenche os campos de contato. */
  function pickContact(contactId: string) {
    form.setValue("contactId", contactId);
    const contact = options.contacts.find((c) => c.id === contactId);
    if (!contact) return;
    form.setValue("contactName", contact.name, { shouldValidate: true });
    form.setValue("contactEmail", contact.email ?? "");
    form.setValue("contactPhone", contact.phone ?? "");
    form.setValue("contactPosition", contact.position ?? "");
  }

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
            <Field label="Cliente já cadastrado">
              <OptionSelect
                control={form.control}
                name="companyId"
                options={options.companies}
                emptyLabel="Ainda não é cliente"
                ariaLabel="Cliente vinculado"
                onChange={() => form.setValue("contactId", "")}
              />
            </Field>
            {companyId ? (
              <Field label="Contato do cliente">
                <Controller
                  control={form.control}
                  name="contactId"
                  render={({ field }) => (
                    <Select
                      value={field.value || NONE}
                      onValueChange={(v) =>
                        !v || v === NONE ? field.onChange("") : pickContact(v)
                      }
                    >
                      <SelectTrigger className="w-full" aria-label="Contato do cliente">
                        <SelectValue>
                          {(value: string | null) =>
                            !value || value === NONE
                              ? companyContacts.length === 0
                                ? "Novo contato (salvo no cliente)"
                                : "Outra pessoa (novo contato)"
                              : (companyContacts.find((c) => c.id === value)?.name ??
                                "Contato")
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>Outra pessoa (novo contato)</SelectItem>
                        {companyContacts.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                            {c.position && (
                              <span className="text-muted-foreground"> · {c.position}</span>
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            ) : (
              <div className="hidden sm:block" />
            )}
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
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold">Negociação</legend>
            <Field label="Funil" htmlFor="df-pipeline">
              {pipelines.length > 1 ? <select id="df-pipeline" value={pipelineId}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                onChange={event => {
                  const next = event.target.value;
                  setPipelineId(next);
                  form.setValue("stageId", availableStages.find(stage => stage.pipelineId === next && !stage.isFinal)?.id ?? "", {
                    shouldValidate: true,
                  });
                }}>
                {pipelines.map(pipeline => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}
              </select> : <Input id="df-pipeline" value={options.pipeline.name} readOnly />}
            </Field>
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
                          stages.find((s) => s.id === value)?.name ??
                          "Selecione"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {stages.map((s) => (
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

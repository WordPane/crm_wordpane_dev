"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { addMinutes, format, setHours, setMinutes, startOfHour } from "date-fns";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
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
import type { MeetingItem } from "@/lib/queries/meetings";
import {
  meetingFormSchema,
  type MeetingFormValues,
} from "@/lib/validations/deal";
import { createMeeting, updateMeeting } from "@/server/actions/meetings";

type Option = { id: string; name: string };

const DURATIONS = [15, 30, 45, 60, 90, 120];
const NONE = "__none__";

function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h${m}` : `${h}h`;
}

/** Próxima hora cheia (ou amanhã às 10h, se já passou das 18h). */
function defaultStart(): string {
  const now = new Date();
  let d = startOfHour(addMinutes(now, 60));
  if (d.getHours() >= 18 || d.getHours() < 8) {
    d = setMinutes(setHours(new Date(now.getTime() + 86_400_000), 10), 0);
  }
  return format(d, "yyyy-MM-dd'T'HH:mm");
}

export function MeetingDialog({
  open,
  onOpenChange,
  meeting,
  dealId,
  defaultTitle,
  defaultGuestEmail,
  owners,
  currentUserId,
  companies = [],
  googleConnected = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Presente = edição. */
  meeting?: MeetingItem;
  dealId?: string;
  defaultTitle?: string;
  defaultGuestEmail?: string | null;
  owners: Option[];
  currentUserId: string;
  companies?: Option[];
  googleConnected?: boolean;
}) {
  const router = useRouter();
  const isEdit = !!meeting;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const form = useForm<MeetingFormValues>({
    resolver: zodResolver(meetingFormSchema),
    defaultValues: meeting
      ? {
          title: meeting.title,
          dealId: meeting.dealId ?? "",
          companyId: meeting.companyId ?? "",
          startsAt: format(new Date(meeting.startsAt), "yyyy-MM-dd'T'HH:mm"),
          durationMinutes: Math.max(
            15,
            Math.round(
              (new Date(meeting.endsAt).getTime() -
                new Date(meeting.startsAt).getTime()) /
                60_000,
            ),
          ),
          location: meeting.location ?? "",
          notes: meeting.notes ?? "",
          ownerId: meeting.ownerId ?? "",
          guestEmail: meeting.guestEmail ?? "",
          sendInvite: meeting.googleManaged ? meeting.googleInvite : false,
          googleMeet: meeting.googleManaged,
        }
      : {
          title: defaultTitle ?? "",
          dealId: dealId ?? "",
          companyId: "",
          startsAt: defaultStart(),
          durationMinutes: 30,
          location: "",
          notes: "",
          ownerId: owners.some((o) => o.id === currentUserId) ? currentUserId : "",
          guestEmail: defaultGuestEmail ?? "",
          sendInvite: !!defaultGuestEmail,
          googleMeet: googleConnected,
          requestId: crypto.randomUUID(),
        },
  });
  const { errors } = form.formState;
  const guestEmail = useWatch({ control: form.control, name: "guestEmail" });

  const useMeet = useWatch({ control: form.control, name: "googleMeet" });

  function onSubmit(values: MeetingFormValues) {
    setError(null);
    const payload: MeetingFormValues = {
      ...values,
      startsAt: new Date(values.startsAt).toISOString(),
    };
    startTransition(async () => {
      const result = isEdit
        ? await updateMeeting(meeting.id, payload)
        : await createMeeting(payload);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      if (result.warning) toast.warning(result.warning);
      toast.success(isEdit ? "Reunião atualizada." : "Reunião agendada.");
      onOpenChange(false);
      if (!isEdit && !dealId && result.id) router.push(`/admin/agenda/reunioes/${result.id}`);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar reunião" : "Agendar reunião"}</DialogTitle>
          <DialogDescription>
            {dealId || meeting?.dealId ? "A reunião aparece na Agenda e na oportunidade." : "Escolha o horário, a empresa e o convidado da reunião."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="mt-title">Assunto *</Label>
            <Input
              id="mt-title"
              placeholder="Ex.: Apresentação da proposta"
              aria-invalid={!!errors.title}
              {...form.register("title")}
            />
            {errors.title && (
              <p className="text-xs text-destructive">{errors.title.message}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <div className="space-y-1.5">
              <Label htmlFor="mt-start">Data e hora *</Label>
              <Input
                id="mt-start"
                type="datetime-local"
                aria-invalid={!!errors.startsAt}
                {...form.register("startsAt")}
              />
              {errors.startsAt && (
                <p className="text-xs text-destructive">{errors.startsAt.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Duração</Label>
              <Controller
                control={form.control}
                name="durationMinutes"
                render={({ field }) => (
                  <Select
                    value={String(field.value)}
                    onValueChange={(v) => field.onChange(Number(v ?? 30))}
                  >
                    <SelectTrigger className="w-full" aria-label="Duração">
                      <SelectValue>
                        {(value: string | null) => durationLabel(Number(value ?? 30))}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {DURATIONS.map((d) => (
                        <SelectItem key={d} value={String(d)}>
                          {durationLabel(d)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          {!dealId && !meeting?.dealId && companies.length > 0 && <div className="space-y-1.5">
            <Label htmlFor="mt-company">Empresa</Label>
            <select id="mt-company" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" {...form.register("companyId")}>
              <option value="">Sem empresa vinculada</option>
              {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>}
          {(googleConnected || meeting?.googleManaged) && (!meeting || meeting.status === "agendada") ? <Controller control={form.control} name="googleMeet" render={({ field }) => (
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!field.value}
              disabled={meeting?.googleManaged} onCheckedChange={value => field.onChange(!!value)} />
              Gerar link do Google Meet
            </label>
          )} /> : <p className="text-xs text-muted-foreground">Para gerar um link do Google Meet, conecte sua conta em Agenda → Google Agenda.</p>}
          {!useMeet && <div className="space-y-1.5">
            <Label htmlFor="mt-location">Local ou link da chamada</Label>
            <Input id="mt-location" placeholder="Endereço ou link da reunião" {...form.register("location")} />
          </div>}

          <div className="space-y-1.5">
            <Label>Responsável</Label>
            <Controller
              control={form.control}
              name="ownerId"
              render={({ field }) => (
                <Select
                  value={field.value || NONE}
                  onValueChange={(v) => field.onChange(!v || v === NONE ? "" : v)}
                >
                  <SelectTrigger className="w-full" aria-label="Responsável">
                    <SelectValue>
                      {(value: string | null) =>
                        owners.find((o) => o.id === value)?.name ?? "Eu mesmo"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {owners.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mt-guest">E-mail do convidado</Label>
            <Input
              id="mt-guest"
              type="email"
              placeholder="cliente@empresa.com"
              aria-invalid={!!errors.guestEmail}
              {...form.register("guestEmail")}
            />
            {errors.guestEmail && (
              <p className="text-xs text-destructive">{errors.guestEmail.message}</p>
            )}
            <Controller
              control={form.control}
              name="sendInvite"
              render={({ field }) => (
                <label className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                  <Checkbox
                    checked={field.value}
                    disabled={!guestEmail}
                    onCheckedChange={(c) => field.onChange(!!c)}
                  />
                  {useMeet ? "Incluir o cliente no convite do Google Agenda" : isEdit
                    ? "Reenviar o convite atualizado por e-mail"
                    : "Enviar convite de calendário por e-mail"}
                </label>
              )}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mt-notes">Pauta / observações</Label>
            <Textarea id="mt-notes" rows={3} {...form.register("notes")} />
          </div>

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
              {isEdit ? "Salvar" : "Agendar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

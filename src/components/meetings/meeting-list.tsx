"use client";

import {
  CalendarCheck,
  CalendarPlus,
  Check,
  Download,
  Loader2,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { MeetingDialog } from "@/components/meetings/meeting-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { googleCalendarUrl } from "@/lib/meetings/calendar-links";
import type { MeetingItem } from "@/lib/queries/meetings";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/utils/format";
import { meetingStatusLabels } from "@/lib/validations/deal";
import { deleteMeeting, retryMeetingSync, setMeetingOutcome } from "@/server/actions/meetings";

type Option = { id: string; name: string };

function isUrl(value: string | null): value is string {
  return !!value && /^https?:\/\//i.test(value);
}

/** Reuniões da oportunidade, com ações de calendário e conclusão. */
export function MeetingList({
  meetings,
  dealId,
  dealTitle,
  guestEmail,
  owners,
  currentUserId,
  googleConnected,
  superAdmin = false,
  showCreate = true,
  companies,
}: {
  meetings: MeetingItem[];
  dealId?: string;
  dealTitle?: string;
  guestEmail?: string | null;
  owners: Option[];
  currentUserId: string;
  companies?: Option[];
  googleConnected?: boolean;
  superAdmin?: boolean;
  showCreate?: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MeetingItem | null>(null);
  const [concluding, setConcluding] = useState<MeetingItem | null>(null);
  const [deleting, setDeleting] = useState<MeetingItem | null>(null);
  // Referência de "agora" fixada na montagem (render puro)
  const [now] = useState(() => Date.now());
  const router = useRouter();

  return (
    <div className="space-y-3">
      {meetings.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma reunião agendada.
        </p>
      ) : (
        <ul className="space-y-2">
          {meetings.map((m) => (
            <MeetingRow
              key={m.id}
              meeting={m}
              superAdmin={superAdmin}
              now={now}
              onEdit={() => setEditing(m)}
              onConclude={() => setConcluding(m)}
              onDelete={() => setDeleting(m)}
            />
          ))}
        </ul>
      )}

      {showCreate && <Button size="sm" variant="outline" className="w-full" onClick={() => setCreating(true)}>
        <Plus />
        Agendar reunião
      </Button>}

      {creating && (
        <MeetingDialog
          open
          onOpenChange={setCreating}
          dealId={dealId}
          defaultTitle={dealTitle}
          defaultGuestEmail={guestEmail}
          owners={owners}
          companies={companies}
          googleConnected={googleConnected}
          currentUserId={currentUserId}
        />
      )}
      {editing && (
        <MeetingDialog
          open
          onOpenChange={(open) => !open && setEditing(null)}
          meeting={editing}
          owners={owners}
          companies={companies}
          googleConnected={googleConnected}
          currentUserId={currentUserId}
        />
      )}
      {concluding && (
        <MeetingOutcomeDialog
          meeting={concluding}
          onOpenChange={(open) => !open && setConcluding(null)}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Excluir reunião"
        description={deleting?.googleOrganizerRemoved && deleting.status === "agendada" ? "O organizador foi excluído. Após excluir esta reunião do CRM, você precisará cancelar o evento original no Google Agenda e avisar os convidados." : deleting?.googleManaged ? "A reunião agendada também será cancelada no Google Agenda e os convidados serão avisados." : `Excluir "${deleting?.title}"? Para avisar os convidados, use "Cancelar reunião".`}
        onConfirm={async () => {
          if (!deleting) return null;
          const result = await deleteMeeting(deleting.id, deleting.googleOrganizerRemoved);
          if ("error" in result) return result.error;
          if (result.warning) toast.warning(result.warning);
          toast.success("Reunião excluída.");
          if (!showCreate) router.push("/admin/agenda");
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}

function MeetingRow({
  meeting: m,
  superAdmin,
  now,
  onEdit,
  onConclude,
  onDelete,
}: {
  meeting: MeetingItem;
  superAdmin: boolean;
  now: number;
  onEdit: () => void;
  onConclude: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const scheduled = m.status === "agendada";
  const past = new Date(m.endsAt).getTime() < now;

  const [confirmManual, setConfirmManual] = useState(false);
  async function cancel(manual = false) {
    const result = await setMeetingOutcome(m.id, { status: "cancelada", manualGoogleCancellation: manual });
    if ("error" in result) return result.error;
    if (result.warning) toast.warning(result.warning);
    toast.success("Reunião cancelada.");
    router.refresh();
    return null;
  }
  function requestCancellation() {
    if (m.googleOrganizerRemoved) { setConfirmManual(true); return; }
    startTransition(async () => {
      const error = await cancel();
      if (error) toast.error(error);
    });
  }

  return (
    <li
      className={cn(
        "space-y-1.5 rounded-lg p-3 ring-1 ring-foreground/10",
        !scheduled && "opacity-70",
        scheduled && past && "ring-amber-400/40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{m.title}</p>
          <p className="text-xs text-muted-foreground">
            {formatDateTime(m.startsAt)}
            {!scheduled && ` · ${meetingStatusLabels[m.status]}`}
            {scheduled && past && (
              <span className="text-amber-700 dark:text-amber-300"> · aguardando resultado</span>
            )}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Ações da reunião ${m.title}`}
                disabled={pending}
              />
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {scheduled && (
              <DropdownMenuItem onClick={onConclude}>
                <Check />
                Registrar resultado
              </DropdownMenuItem>
            )}
            {!m.googleManaged && <DropdownMenuItem
              onClick={() =>
                window.open(
                  googleCalendarUrl({
                    id: m.id,
                    title: m.title,
                    startsAt: new Date(m.startsAt),
                    endsAt: new Date(m.endsAt),
                    location: m.location,
                    description: m.notes,
                  }),
                  "_blank",
                  "noopener",
                )
              }
            >
              <CalendarPlus />
              Adicionar ao Google Agenda
            </DropdownMenuItem>}
            <DropdownMenuItem
              onClick={() => window.location.assign(`/api/meetings/${m.id}/ics`)}
            >
              <Download />
              Baixar convite (.ics)
            </DropdownMenuItem>
            {(scheduled || !m.googleManaged) && <DropdownMenuItem onClick={onEdit}>
              <Pencil />
              Editar
            </DropdownMenuItem>}
            {scheduled && (
              <DropdownMenuItem disabled={m.googleOrganizerRemoved && !superAdmin} onClick={requestCancellation}>
                <X />
                Cancelar reunião
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" disabled={scheduled && m.googleOrganizerRemoved && !superAdmin} onClick={onDelete}>
              <Trash2 />
              Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {m.guestEmails.length > 0 && (
        <p className="flex gap-1.5 text-xs text-muted-foreground">
          <Users aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span className="min-w-0 wrap-anywhere"><span className="sr-only">Convidados: </span>{m.guestEmails.join(", ")}</span>
        </p>
      )}
      {m.googleOrganizerRemoved && scheduled && <p className="text-xs text-muted-foreground">O organizador foi excluído. Um superadministrador pode encerrar a reunião no CRM e cancelar o evento original no Google Agenda.</p>}
      <ConfirmDialog open={confirmManual} onOpenChange={setConfirmManual} title="Cancelar reunião no CRM?" confirmLabel="Cancelar reunião no CRM"
        description="O organizador foi excluído. Você precisará cancelar o evento original no Google Agenda e avisar os convidados."
        onConfirm={() => cancel(true)} />
      {m.googleMeetUrl && scheduled && <a href={m.googleMeetUrl} target="_blank" rel="noreferrer"
        className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <Video className="size-4" />Entrar no Google Meet
      </a>}
      {m.googleSyncPending && scheduled && <div className="flex flex-wrap items-center gap-2 text-xs">
        <span>Google Meet aguardando sincronização.</span>
        <Button variant="outline" size="xs" disabled={pending} onClick={() => startTransition(async () => {
          const result = await retryMeetingSync(m.id);
          if ("error" in result) toast.error(result.error); else toast.success("Reunião sincronizada.");
          router.refresh();
        })}>Sincronizar Google Meet</Button>
      </div>}
      {m.location &&
        (isUrl(m.location) ? (
          <a
            href={m.location}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-full items-center gap-1 truncate text-xs text-primary hover:underline"
          >
            <Video className="size-3.5 shrink-0" />
            <span className="truncate">Entrar na chamada</span>
          </a>
        ) : (
          <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3.5 shrink-0" />
            {m.location}
          </p>
        ))}
      {m.outcome && (
        <p className="flex gap-1.5 text-xs text-muted-foreground">
          <CalendarCheck className="mt-0.5 size-3.5 shrink-0" />
          <span className="whitespace-pre-wrap">{m.outcome}</span>
        </p>
      )}
    </li>
  );
}

function MeetingOutcomeDialog({
  meeting,
  onOpenChange,
}: {
  meeting: MeetingItem;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [outcome, setOutcome] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await setMeetingOutcome(meeting.id, {
        status: "realizada",
        outcome,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast.success("Resultado registrado.");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Como foi a reunião?</DialogTitle>
          <DialogDescription>
            {meeting.title} · {formatDateTime(meeting.startsAt)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="mt-outcome">Resumo e próximos passos</Label>
          <Textarea
            id="mt-outcome"
            rows={4}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            placeholder="O que foi decidido, objeções, o que ficou de enviar…"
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
            Marcar como realizada
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

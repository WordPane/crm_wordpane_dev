"use client";

import {
  Building2,
  Check,
  FileText,
  Loader2,
  Pencil,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { format } from "date-fns";

import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  DealFormDialog,
  type DealFormOptions,
} from "@/components/deals/deal-form-dialog";
import { DealLostDialog } from "@/components/deals/deal-lost-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { DealDetail } from "@/lib/queries/deals";
import { cn } from "@/lib/utils";
import { formatQuoteNumber } from "@/lib/utils/format";
import {
  contactChannelLabels,
  contactChannels,
  type ContactChannel,
} from "@/lib/validations/deal";
import {
  logDealContact,
  convertDealToCompany,
  createQuoteFromDeal,
  deleteDeal,
  moveDeal,
} from "@/server/actions/deals";

/** Trilha de etapas clicável (funil) no topo da oportunidade. */
export function DealStageTrack({
  deal,
  stages,
}: {
  deal: DealDetail;
  stages: DealFormOptions["stages"];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lostStage, setLostStage] = useState<string | null>(null);
  const openStages = stages.filter((s) => !s.isFinal);
  const wonStage = stages.find((s) => s.isFinal && s.isWon);
  const lostStages = stages.filter((s) => s.isFinal && !s.isWon);
  const currentIndex = openStages.findIndex((s) => s.id === deal.stageId);
  const closed = deal.stage?.isFinal ?? false;

  function move(stageId: string, reason?: string) {
    startTransition(async () => {
      const result = await moveDeal(deal.id, stageId, reason);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <ol className="flex gap-1" aria-label="Etapas do funil">
        {openStages.map((s, index) => {
          const reached = !closed && currentIndex >= index;
          const current = s.id === deal.stageId;
          return (
            <li key={s.id} className="min-w-0 flex-1">
              <button
                type="button"
                disabled={pending || current}
                onClick={() => move(s.id)}
                title={`Mover para ${s.name}`}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "group w-full space-y-1.5 text-left disabled:cursor-default",
                )}
              >
                <span
                  className="block h-1.5 rounded-full bg-muted transition-colors group-hover:bg-foreground/25"
                  style={reached ? { backgroundColor: s.color } : undefined}
                />
                <span
                  className={cn(
                    "block truncate text-xs",
                    current ? "font-semibold text-foreground" : "text-muted-foreground",
                  )}
                >
                  {s.name}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap gap-2">
        {wonStage && deal.stageId !== wonStage.id && (
          <Button size="sm" disabled={pending} onClick={() => move(wonStage.id)}>
            {pending ? <Loader2 className="animate-spin" /> : <Check />}
            Marcar como ganha
          </Button>
        )}
        {lostStages
          .filter((s) => s.id !== deal.stageId)
          .map((s) => (
            <Button
              key={s.id}
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setLostStage(s.id)}
            >
              Marcar como {s.name.toLowerCase()}
            </Button>
          ))}
        {closed && openStages[0] && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => move(openStages[openStages.length - 1].id)}
          >
            Reabrir negociação
          </Button>
        )}
      </div>

      <DealLostDialog
        open={lostStage !== null}
        onOpenChange={(open) => !open && setLostStage(null)}
        onConfirm={async (reason) => {
          if (!lostStage) return null;
          const result = await moveDeal(deal.id, lostStage, reason);
          if ("error" in result) return result.error;
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}

/** Botões do cabeçalho: editar, gerar orçamento, converter, excluir. */
export function DealHeaderActions({
  deal,
  options,
  currentUserId,
  canDelete,
  canOpenCompany,
  canConvert,
  canQuotes,
}: {
  deal: DealDetail;
  options: DealFormOptions;
  currentUserId: string;
  canDelete: boolean;
  canOpenCompany: boolean;
  canConvert: boolean;
  canQuotes: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pending, startTransition] = useTransition();

  function generateQuote() {
    startTransition(async () => {
      const result = await createQuoteFromDeal(deal.id);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Orçamento criado em rascunho.");
      router.push(`/admin/orcamentos/${result.id}/editar`);
    });
  }

  function convert() {
    startTransition(async () => {
      const result = await convertDealToCompany(deal.id);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Cliente cadastrado. Complete os dados quando puder.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canQuotes && (deal.quoteId ? (
        <Button
          size="sm"
          variant="outline"
          render={<Link href={`/admin/orcamentos/${deal.quoteId}`} />}
        >
          <FileText />
          {deal.quoteNumber
            ? `Ver ${formatQuoteNumber(deal.quoteNumber)}`
            : "Ver orçamento"}
        </Button>
      ) : (
        <Button size="sm" disabled={pending} onClick={generateQuote}>
          {pending ? <Loader2 className="animate-spin" /> : <FileText />}
          Gerar orçamento
        </Button>
      ))}
      {deal.companyId && canOpenCompany && (
        <Button
          size="sm"
          variant="outline"
          render={<Link href={`/admin/clientes/${deal.companyId}`} />}
        >
          <Building2 />
          Ver cliente
        </Button>
      )}
      {!deal.companyId && canConvert && (
        <Button size="sm" variant="outline" disabled={pending} onClick={convert}>
          <Building2 />
          Converter em cliente
        </Button>
      )}
      <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
        <Pencil />
        Editar
      </Button>
      {canDelete && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Excluir oportunidade"
          onClick={() => setDeleting(true)}
        >
          <Trash2 />
        </Button>
      )}

      {editing && (
        <DealFormDialog
          open
          onOpenChange={setEditing}
          options={options}
          deal={deal}
          currentUserId={currentUserId}
        />
      )}

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Excluir oportunidade"
        description={`Excluir "${deal.title}"? O histórico será perdido. Orçamentos e clientes gerados continuam cadastrados.`}
        onConfirm={async () => {
          const result = await deleteDeal(deal.id);
          if ("error" in result) return result.error;
          toast.success("Oportunidade excluída.");
          router.push("/admin/vendas");
          return null;
        }}
      />
    </div>
  );
}

const QUICK_NEXT = [
  { label: "Manter", value: "keep" },
  { label: "Amanhã", days: 1 },
  { label: "Em 3 dias", days: 3 },
  { label: "Em 1 semana", days: 7 },
  { label: "Em 2 semanas", days: 14 },
  { label: "Sem retorno", value: "" },
] as const;

/** Próximo dia útil às 9h, `days` dias à frente (fuso do navegador). */
function nextAt(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  if (d.getDay() === 6) d.setDate(d.getDate() + 2);
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return format(d, "yyyy-MM-dd'T'HH:mm");
}

/**
 * Registro de contato: canal + o que foi conversado + quando falar de
 * novo. Alimenta o histórico, o "último contato" e os lembretes.
 */
export function DealContactForm({ dealId }: { dealId: string }) {
  const router = useRouter();
  const [channel, setChannel] = useState<ContactChannel>("whatsapp");
  const [text, setText] = useState("");
  /** "keep" | "" | yyyy-MM-ddTHH:mm (local) */
  const [next, setNext] = useState<string>("keep");
  const [pending, startTransition] = useTransition();
  const isCustomNext = next !== "keep" && next !== "";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    startTransition(async () => {
      const result = await logDealContact(dealId, {
        channel,
        text,
        nextContactAt:
          next === "keep" || next === "" ? next : new Date(next).toISOString(),
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setText("");
      setNext("keep");
      toast.success(
        channel === "nota" ? "Anotação registrada." : "Contato registrado.",
      );
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Canal">
        {contactChannels.map((c) => (
          <Button
            key={c}
            type="button"
            size="xs"
            role="radio"
            aria-checked={channel === c}
            variant={channel === c ? "secondary" : "ghost"}
            onClick={() => setChannel(c)}
          >
            {contactChannelLabels[c]}
          </Button>
        ))}
      </div>
      <Textarea
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          channel === "nota"
            ? "Anotação interna…"
            : "O que foi conversado? Objeções, interesse, próximos passos…"
        }
        aria-label="Descrição do contato"
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">Próximo retorno:</span>
        {QUICK_NEXT.map((q) => {
          const value = "days" in q ? nextAt(q.days) : q.value;
          const active = "days" in q ? next === value : next === q.value;
          return (
            <Button
              key={q.label}
              type="button"
              size="xs"
              variant={active ? "secondary" : "outline"}
              onClick={() => setNext(value)}
            >
              {q.label}
            </Button>
          );
        })}
        <Input
          type="datetime-local"
          aria-label="Data e hora do próximo retorno"
          className={cn("h-7 w-auto text-xs", isCustomNext && "ring-1 ring-primary/40")}
          value={isCustomNext ? next : ""}
          onChange={(e) => setNext(e.target.value || "keep")}
        />
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending || !text.trim()}>
          {pending && <Loader2 className="animate-spin" />}
          {channel === "nota" ? "Salvar anotação" : "Registrar contato"}
        </Button>
      </div>
    </form>
  );
}

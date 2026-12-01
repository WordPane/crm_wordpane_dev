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

import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  DealFormDialog,
  type DealFormOptions,
} from "@/components/deals/deal-form-dialog";
import { DealLostDialog } from "@/components/deals/deal-lost-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { DealDetail } from "@/lib/queries/deals";
import { cn } from "@/lib/utils";
import { formatQuoteNumber } from "@/lib/utils/format";
import {
  addDealNote,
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
}: {
  deal: DealDetail;
  options: DealFormOptions;
  currentUserId: string;
  canDelete: boolean;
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
      {deal.quoteId ? (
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
      )}
      {deal.companyId ? (
        <Button
          size="sm"
          variant="outline"
          render={<Link href={`/admin/clientes/${deal.companyId}`} />}
        >
          <Building2 />
          Ver cliente
        </Button>
      ) : (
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

/** Campo de anotação rápida que entra no histórico. */
export function DealNoteForm({ dealId }: { dealId: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    startTransition(async () => {
      const result = await addDealNote(dealId, { text });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setText("");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <Textarea
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Registre o que aconteceu: ligação, retorno, objeção do cliente…"
        aria-label="Nova anotação"
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending || !text.trim()}>
          {pending && <Loader2 className="animate-spin" />}
          Adicionar ao histórico
        </Button>
      </div>
    </form>
  );
}

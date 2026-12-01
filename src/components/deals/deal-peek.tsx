"use client";

import {
  ArrowUpRight,
  CalendarClock,
  Mail,
  MessageCircle,
  Phone,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { StatusColorChip } from "@/components/chips";
import { DealContactForm } from "@/components/deals/deal-detail-actions";
import { DealTagPicker } from "@/components/deals/deal-tag-picker";
import { LeadScoreDetail } from "@/components/deals/lead-score";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { DealListItem, DealStageOption } from "@/lib/queries/deals";
import type { TagItem } from "@/lib/queries/tags";
import { whatsappHref } from "@/lib/format";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils/format";
import { dealSourceLabels } from "@/lib/validations/deal";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

/**
 * Painel lateral com o resumo da oportunidade: abre por cima do funil
 * para agir rápido (contato, etapa, registro) sem perder o lugar.
 */
export function DealPeek({
  deal,
  allTags,
  stages,
  pending,
  onMove,
  onOpenChange,
}: {
  deal: DealListItem | null;
  allTags: TagItem[];
  stages: DealStageOption[];
  pending: boolean;
  onMove: (dealId: string, stageId: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  // "Agora" fixado na montagem (render puro)
  const [now] = useState(() => Date.now());
  const stage = deal ? stages.find((s) => s.id === deal.stageId) : undefined;
  const org = deal ? (deal.companyName ?? deal.contactCompany) : null;
  const wa = deal ? whatsappHref(deal.contactPhone) : null;
  const overdue =
    !!deal?.nextContactAt &&
    !deal.closedAt &&
    new Date(deal.nextContactAt).getTime() < now;

  return (
    <Sheet open={deal !== null} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {deal && (
          <>
            <SheetHeader className="gap-2 border-b border-border p-5 pr-12">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>#{deal.number}</span>
                {stage && <StatusColorChip name={stage.name} color={stage.color} />}
              </div>
              <SheetTitle className="text-lg leading-snug font-semibold">
                {deal.title}
              </SheetTitle>
              <SheetDescription>
                {deal.contactName}
                {org && ` · ${org}`}
              </SheetDescription>
              <p className="text-2xl font-extrabold tabular-nums">
                {formatCurrency(deal.valueCents)}
                {deal.recurring && (
                  <span className="text-sm font-normal text-muted-foreground">/mês</span>
                )}
              </p>
              <DealTagPicker key={deal.id} dealId={deal.id} value={deal.tags} allTags={allTags} />
            </SheetHeader>

            <div className="space-y-5 p-5">
              {/* Contato rápido */}
              <div className="flex flex-wrap gap-2">
                {wa && (
                  <Button
                    size="sm"
                    variant="outline"
                    render={<a href={wa} target="_blank" rel="noreferrer" />}
                  >
                    <MessageCircle />
                    WhatsApp
                  </Button>
                )}
                {deal.contactPhone && (
                  <Button
                    size="sm"
                    variant="outline"
                    render={<a href={`tel:${deal.contactPhone.replace(/\D/g, "")}`} />}
                  >
                    <Phone />
                    Ligar
                  </Button>
                )}
                {deal.contactEmail && (
                  <Button
                    size="sm"
                    variant="outline"
                    render={<a href={`mailto:${deal.contactEmail}`} />}
                  >
                    <Mail />
                    E-mail
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  render={<Link href={`/admin/vendas/${deal.id}`} />}
                >
                  Abrir completa
                  <ArrowUpRight />
                </Button>
              </div>

              {/* Etapa */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Etapa</p>
                <Select
                  value={deal.stageId ?? ""}
                  onValueChange={(v) => v && v !== deal.stageId && onMove(deal.id, v)}
                  disabled={pending}
                >
                  <SelectTrigger className="w-full" aria-label="Etapa da oportunidade">
                    <SelectValue>
                      {(value: string | null) =>
                        stages.find((s) => s.id === value)?.name ?? "Sem etapa"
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
              </div>

              {deal.score && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Pontuação do lead</p>
                  <LeadScoreDetail score={deal.score} />
                </div>
              )}

              <dl className="divide-y divide-border/70">
                <Row label="Próximo contato">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1",
                      overdue && "font-medium text-red-700 dark:text-red-300",
                    )}
                  >
                    <CalendarClock className="size-3.5" />
                    {deal.nextContactAt && !deal.closedAt
                      ? formatDateTime(deal.nextContactAt)
                      : "—"}
                  </span>
                </Row>
                <Row label="Telefone">{deal.contactPhone ?? "—"}</Row>
                <Row label="E-mail">
                  <span className="break-all">{deal.contactEmail ?? "—"}</span>
                </Row>
                <Row label="Origem">{dealSourceLabels[deal.source]}</Row>
                <Row label="Previsão">
                  {deal.expectedCloseDate ? formatDate(deal.expectedCloseDate) : "—"}
                </Row>
                <Row label="Responsável">
                  <span className="inline-flex items-center gap-1">
                    <UserRound className="size-3.5 text-muted-foreground" />
                    {deal.ownerName ?? "Sem responsável"}
                  </span>
                </Row>
                <Row label="Criada em">{formatDate(deal.createdAt)}</Row>
              </dl>

              {/* Registrar contato sem sair do funil */}
              <div className="space-y-2 rounded-xl bg-muted/50 p-3 ring-1 ring-foreground/5">
                <p className="text-sm font-medium">Registrar contato</p>
                <DealContactForm key={deal.id} dealId={deal.id} />
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

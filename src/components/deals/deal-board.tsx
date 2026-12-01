"use client";

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  ArrowDownWideNarrow,
  CalendarClock,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Search,
  Target,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { StatusColorChip } from "@/components/chips";
import {
  DealFormDialog,
  type DealFormOptions,
} from "@/components/deals/deal-form-dialog";
import { DealLostDialog } from "@/components/deals/deal-lost-dialog";
import { DealPeek } from "@/components/deals/deal-peek";
import { LeadScoreBadge } from "@/components/deals/lead-score";
import { TagChips } from "@/components/tags/tag-chips";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ViewToggle, type ViewMode } from "@/components/ui/view-toggle";
import type { DealListItem, DealStageOption } from "@/lib/queries/deals";
import { whatsappHref } from "@/lib/format";
import { useViewPreference } from "@/lib/use-view-preference";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils/format";
import { dealSourceLabels, dealSources } from "@/lib/validations/deal";
import { moveDeal } from "@/server/actions/deals";

const ALL = "todos";
/** Etapas finais mostram só o que fechou nos últimos 30 dias. */
const CLOSED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** Clique simples abre o painel; Ctrl/⌘/meio abrem a página completa. */
function openPeek(
  e: React.MouseEvent,
  dealId: string,
  onOpen?: (dealId: string) => void,
) {
  if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  onOpen(dealId);
}

function isPast(value: Date | null): boolean {
  return !!value && new Date(value).getTime() < Date.now();
}

export function DealBoard({
  deals,
  options,
  currentUserId,
  pipelineNav,
}: {
  deals: DealListItem[];
  options: DealFormOptions;
  currentUserId: string;
  pipelineNav: React.ReactNode;
}) {
  const router = useRouter();
  const { stages } = options;
  const [view, setView] = useViewPreference<ViewMode>("view:deals", "kanban");
  const [ownerFilter, setOwnerFilter] = useViewPreference<string>(
    "filter:deals-owner",
    ALL,
  );
  const [sourceFilter, setSourceFilter] = useState<string>(ALL);
  const [tagFilter, setTagFilter] = useState<string>(ALL);
  const [search, setSearch] = useState("");
  const [dialogStage, setDialogStage] = useState<string | null>(null);
  const [lostTarget, setLostTarget] = useState<{
    dealId: string;
    stageId: string;
  } | null>(null);
  const [activeDeal, setActiveDeal] = useState<DealListItem | null>(null);
  // Oportunidade aberta no painel lateral
  const [peekId, setPeekId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [optimisticDeals, applyMove] = useOptimistic(
    deals,
    (state, move: { dealId: string; stageId: string }) =>
      state.map((d) =>
        d.id === move.dealId
          ? { ...d, stageId: move.stageId, position: -Infinity }
          : d,
      ),
  );
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );

  const term = search.trim().toLowerCase();
  const visible = optimisticDeals.filter((d) => {
    if (ownerFilter === "minhas" && d.ownerId !== currentUserId) return false;
    if (ownerFilter !== ALL && ownerFilter !== "minhas" && d.ownerId !== ownerFilter)
      return false;
    if (sourceFilter !== ALL && d.source !== sourceFilter) return false;
    if (tagFilter !== ALL && !d.tags.some((t) => t.id === tagFilter)) return false;
    if (term) {
      const haystack = [
        d.title,
        d.contactName,
        d.contactCompany,
        d.companyName,
        d.contactEmail,
        d.contactPhone,
        ...d.tags.map((t) => t.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });

  const stageById = new Map(stages.map((s) => [s.id, s]));
  const withoutActiveStage = visible.filter(deal => !deal.stageId || !stageById.has(deal.stageId));
  const peekDeal = peekId ? (optimisticDeals.find((d) => d.id === peekId) ?? null) : null;
  const columns = stages.map((stage) => {
    const items = visible
      .filter((d) => d.stageId === stage.id)
      .filter(
        (d) =>
          !stage.isFinal ||
          !d.closedAt ||
          Date.now() - new Date(d.closedAt).getTime() < CLOSED_WINDOW_MS,
      )
      .sort((a, b) => a.position - b.position);
    const total = items.reduce((sum, d) => sum + d.valueCents, 0);
    return {
      stage,
      items,
      total,
      weighted: Math.round((total * stage.probability) / 100),
    };
  });

  function move(dealId: string, stageId: string, reason?: string) {
    const stage = stageById.get(stageId);
    if (stage?.isFinal && !stage.isWon && !reason) {
      setLostTarget({ dealId, stageId });
      return;
    }
    startTransition(async () => {
      applyMove({ dealId, stageId });
      const result = await moveDeal(dealId, stageId, reason);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(
        stage?.isWon ? "Venda ganha! Parabéns." : `Movida para ${stage?.name}.`,
      );
      router.refresh();
    });
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveDeal(deals.find((d) => d.id === event.active.id) ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDeal(null);
    const overId = event.over?.id;
    if (typeof overId !== "string") return;
    const deal = deals.find((d) => d.id === event.active.id);
    if (!deal || deal.stageId === overId) return;
    move(deal.id, overId);
  }

  return (
    <div className="min-w-0 max-w-full space-y-4">
      <div className="z-20 space-y-2 rounded-lg bg-background py-2 lg:sticky lg:top-14">
        {pipelineNav}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar contato, empresa, título…"
              className="pl-8"
              aria-label="Buscar oportunidades"
            />
          </div>

          <Select
            value={ownerFilter}
            onValueChange={(v) => setOwnerFilter(v ?? ALL)}
          >
            <SelectTrigger className="w-44 max-w-full" aria-label="Filtrar por responsável">
              <SelectValue>
                {(value: string | null) => {
                  if (!value || value === ALL) return "Todos os responsáveis";
                  if (value === "minhas") return "Só as minhas";
                  return (
                    options.owners.find((o) => o.id === value)?.name ?? "Responsável"
                  );
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos os responsáveis</SelectItem>
              <SelectItem value="minhas">Só as minhas</SelectItem>
              {options.owners.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={sourceFilter}
            onValueChange={(v) => setSourceFilter(v ?? ALL)}
          >
            <SelectTrigger className="w-44 max-w-full" aria-label="Filtrar por origem">
              <SelectValue>
                {(value: string | null) =>
                  !value || value === ALL
                    ? "Todas as origens"
                    : dealSourceLabels[value as DealListItem["source"]]
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas as origens</SelectItem>
              {dealSources.map((s) => (
                <SelectItem key={s} value={s}>
                  {dealSourceLabels[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {options.tags.length > 0 && (
            <Select value={tagFilter} onValueChange={(v) => setTagFilter(v ?? ALL)}>
              <SelectTrigger className="w-40" aria-label="Filtrar por etiqueta">
                <SelectValue>
                  {(value: string | null) =>
                    !value || value === ALL
                      ? "Todas as etiquetas"
                      : (options.tags.find((t) => t.id === value)?.name ?? "Etiqueta")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as etiquetas</SelectItem>
                {options.tags.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: t.color }}
                    />
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <ViewToggle value={view} onChange={setView} />

          <Button className="sm:ml-auto" onClick={() => setDialogStage("")}>
            <Plus />
            Nova oportunidade
          </Button>
        </div>
      </div>

      {view === "kanban" && withoutActiveStage.length > 0 && (
        <details className="rounded-lg border bg-card p-3">
          <summary className="cursor-pointer text-sm font-semibold">Oportunidades sem etapa ativa ({withoutActiveStage.length})</summary>
          <ul className="mt-2 divide-y">
            {withoutActiveStage.map(deal => <li key={deal.id} className="py-2">
              <Link className="text-sm text-primary hover:underline" href={`/admin/vendas/${deal.id}`}>{deal.title}</Link>
            </li>)}
          </ul>
        </details>
      )}
      {stages.length === 0 ? (
        <EmptyState
          title="Nenhuma etapa configurada"
          text="Cadastre as etapas do funil em Configurações para começar."
        />
      ) : view === "kanban" ? (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveDeal(null)}
        >
          <div
            role="region"
            aria-label="Etapas do funil de vendas"
            tabIndex={0}
            className="flex w-full min-w-0 gap-3 overflow-x-auto overscroll-x-contain rounded-xl px-1 pt-1 pb-3 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {columns.map((column) => (
              <StageColumn
                key={column.stage.id}
                stage={column.stage}
                count={column.items.length}
                total={column.total}
                weighted={column.weighted}
                onAdd={
                  column.stage.isFinal
                    ? undefined
                    : () => setDialogStage(column.stage.id)
                }
              >
                {column.items.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-xs text-muted-foreground">
                    {column.stage.isFinal
                      ? "Nada nos últimos 30 dias."
                      : "Arraste uma oportunidade para cá."}
                  </p>
                ) : (
                  column.items.map((deal) => (
                    <DraggableDealCard
                      key={deal.id}
                      deal={deal}
                      stages={stages}
                      pending={pending}
                      onMove={move}
                      onOpen={setPeekId}
                    />
                  ))
                )}
              </StageColumn>
            ))}
          </div>
          <DragOverlay>
            {activeDeal ? <DealCardBody deal={activeDeal} dragging /> : null}
          </DragOverlay>
        </DndContext>
      ) : visible.length === 0 ? (
        <EmptyState
          title={deals.length === 0 ? "Nenhuma oportunidade ainda" : "Nada nos filtros"}
          text={
            deals.length === 0
              ? "Cadastre o primeiro lead para começar a acompanhar suas vendas."
              : "Ajuste a busca ou os filtros para ver mais oportunidades."
          }
        />
      ) : (
        <DealTable deals={visible} stageById={stageById} onOpen={setPeekId} />
      )}

      {dialogStage !== null && (
        <DealFormDialog
          open
          onOpenChange={(open) => !open && setDialogStage(null)}
          options={options}
          defaultStageId={dialogStage || undefined}
          currentUserId={currentUserId}
        />
      )}

      <DealPeek
        deal={peekDeal}
        allTags={options.tags}
        stages={stages}
        pending={pending}
        onMove={move}
        onOpenChange={(open) => !open && setPeekId(null)}
      />

      <DealLostDialog
        open={lostTarget !== null}
        onOpenChange={(open) => !open && setLostTarget(null)}
        onConfirm={async (reason) => {
          if (!lostTarget) return null;
          const result = await moveDeal(lostTarget.dealId, lostTarget.stageId, reason);
          if ("error" in result) return result.error;
          toast.success("Oportunidade marcada como perdida.");
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl bg-card py-16 text-center ring-1 ring-foreground/10">
      <Target className="size-12 text-muted-foreground/40" />
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function StageColumn({
  stage,
  count,
  total,
  weighted,
  onAdd,
  children,
}: {
  stage: DealStageOption;
  count: number;
  total: number;
  weighted: number;
  onAdd?: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  return (
    <section
      ref={setNodeRef}
      className={cn(
        "flex w-72 max-w-full shrink-0 flex-col gap-2 rounded-xl p-2 ring-1 transition-colors",
        isOver ? "bg-primary/5 ring-primary/40" : "bg-foreground/[0.03] ring-foreground/5",
      )}
    >
      <header className="space-y-1 px-1 pt-1">
        <div className="flex items-center justify-between gap-2">
          <StatusColorChip name={stage.name} color={stage.color} />
          <div className="flex items-center gap-1">
            <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
            {onAdd && (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Nova oportunidade em ${stage.name}`}
                onClick={onAdd}
              >
                <Plus />
              </Button>
            )}
          </div>
        </div>
        <p className="flex items-baseline justify-between gap-2 text-sm font-semibold tabular-nums">
          {formatCurrency(total)}
          {!stage.isFinal && total > 0 && (
            <span
              className="text-xs font-normal text-muted-foreground"
              title={`Chance de fechar nesta etapa: ${stage.probability}%`}
            >
              {stage.probability}% · {formatCurrency(weighted)}
            </span>
          )}
        </p>
      </header>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

function DraggableDealCard({
  deal,
  stages,
  pending,
  onMove,
  onOpen,
}: {
  deal: DealListItem;
  stages: DealStageOption[];
  pending: boolean;
  onMove: (dealId: string, stageId: string) => void;
  onOpen: (dealId: string) => void;
}) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: deal.id });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      className={cn("cursor-grab active:cursor-grabbing", isDragging && "opacity-40")}
    >
      <DealCardBody
        deal={deal}
        onOpen={onOpen}
        menu={
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Mover oportunidade"
                  disabled={pending}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                />
              }
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {stages
                .filter((s) => s.id !== deal.stageId)
                .map((s) => (
                  <DropdownMenuItem key={s.id} onClick={() => onMove(deal.id, s.id)}>
                    Mover para {s.name}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
    </div>
  );
}

function DealCardBody({
  deal,
  menu,
  dragging,
  onOpen,
}: {
  deal: DealListItem;
  menu?: React.ReactNode;
  dragging?: boolean;
  onOpen?: (dealId: string) => void;
}) {
  const org = deal.companyName ?? deal.contactCompany;
  const wa = whatsappHref(deal.contactPhone);
  const overdue = isPast(deal.nextContactAt) && !deal.closedAt;

  return (
    <article
      className={cn(
        "space-y-2.5 rounded-lg bg-card p-3 shadow-xs ring-1 ring-foreground/10 transition-shadow hover:ring-foreground/20 dark:bg-background dark:shadow-none",
        dragging && "shadow-xl ring-primary/40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/admin/vendas/${deal.id}`}
            onClick={(e) => openPeek(e, deal.id, onOpen)}
            className="line-clamp-2 text-sm font-medium hover:text-primary"
          >
            {deal.title}
          </Link>
          <p className="truncate text-xs text-muted-foreground">
            {deal.contactName}
            {org && ` · ${org}`}
          </p>
        </div>
        {menu}
      </div>

      {(deal.tags.length > 0 || deal.score) && (
        <div className="flex items-start justify-between gap-2">
          <TagChips tags={deal.tags} max={2} />
          {deal.score && <LeadScoreBadge score={deal.score} className="ml-auto shrink-0" />}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold tabular-nums">
          {formatCurrency(deal.valueCents)}
          {deal.recurring && (
            <span className="text-xs font-normal text-muted-foreground">/mês</span>
          )}
        </span>
        {wa && (
          <a
            href={wa}
            target="_blank"
            rel="noreferrer"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-green transition-colors hover:bg-green/10"
            aria-label={`Abrir WhatsApp de ${deal.contactName}`}
          >
            <MessageCircle className="size-3.5" />
            WhatsApp
          </a>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {deal.nextContactAt && !deal.closedAt ? (
          <span
            className={cn(
              "inline-flex items-center gap-1",
              overdue && "font-medium text-red-700 dark:text-red-300",
            )}
            title="Próximo contato"
          >
            <CalendarClock className="size-3.5" />
            {formatDateTime(deal.nextContactAt)}
          </span>
        ) : (
          <span>{deal.closedAt ? "Encerrada" : "Sem retorno agendado"}</span>
        )}
        <span className="truncate">{deal.ownerName ?? "Sem responsável"}</span>
      </div>
    </article>
  );
}

function DealTable({
  deals,
  stageById,
  onOpen,
}: {
  deals: DealListItem[];
  stageById: Map<string, DealStageOption>;
  onOpen: (dealId: string) => void;
}) {
  // Ordenar pela pontuação (mais quentes primeiro) ou manter a ordem do funil
  const [byScore, setByScore] = useState(false);
  const rows = byScore
    ? [...deals].sort((a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1))
    : deals;
  return (
    <div className="min-w-0 rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="flex justify-end border-b px-3 py-2">
        <Button
          variant={byScore ? "secondary" : "ghost"}
          size="sm"
          aria-pressed={byScore}
          onClick={() => setByScore((value) => !value)}
        >
          <ArrowDownWideNarrow />
          Ordenar por pontuação
        </Button>
      </div>
      <Table responsive>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-4">Oportunidade</TableHead>
            <TableHead aria-sort={byScore ? "descending" : "none"}>Pontuação</TableHead>
            <TableHead>Etapa</TableHead>
            <TableHead className="text-right">Valor</TableHead>
            <TableHead>Origem</TableHead>
            <TableHead>Próximo contato</TableHead>
            <TableHead>Previsão</TableHead>
            <TableHead className="pr-4">Responsável</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((d) => {
            const stage = d.stageId ? stageById.get(d.stageId) : undefined;
            return (
              <TableRow key={d.id}>
                <TableCell className="pl-4">
                  <Link
                    href={`/admin/vendas/${d.id}`}
                    onClick={(e) => openPeek(e, d.id, onOpen)}
                    className="block font-medium hover:text-primary"
                  >
                    {d.title}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {d.contactName}
                      {(d.companyName ?? d.contactCompany) &&
                        ` · ${d.companyName ?? d.contactCompany}`}
                    </span>
                  </Link>
                  <TagChips tags={d.tags} max={3} className="mt-1" />
                </TableCell>
                <TableCell label="Pontuação">
                  {d.score ? <LeadScoreBadge score={d.score} /> : "—"}
                </TableCell>
                <TableCell label="Etapa">
                  {stage ? (
                    <StatusColorChip name={stage.name} color={stage.color} />
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell label="Valor" className="text-right tabular-nums">
                  {formatCurrency(d.valueCents)}
                  {d.recurring && (
                    <span className="text-xs text-muted-foreground">/mês</span>
                  )}
                </TableCell>
                <TableCell label="Origem" className="text-muted-foreground">
                  {dealSourceLabels[d.source]}
                </TableCell>
                <TableCell
                  label="Próximo contato"
                  className={cn(
                    "text-muted-foreground",
                    isPast(d.nextContactAt) && !d.closedAt && "text-red-700 dark:text-red-300",
                  )}
                >
                  {d.nextContactAt ? formatDateTime(d.nextContactAt) : "—"}
                </TableCell>
                <TableCell label="Previsão" className="text-muted-foreground">
                  {d.expectedCloseDate ? formatDate(d.expectedCloseDate) : "—"}
                </TableCell>
                <TableCell label="Responsável" className="pr-4 text-muted-foreground">
                  {d.ownerName ?? "—"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

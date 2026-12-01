"use client";

import { useMemo, useState } from "react";
import { TimeEntriesList } from "@/components/time/time-entries-list";
import { TimeEntryForm } from "@/components/time/time-entry-form";
import { ChargeTimeButton } from "@/components/time/charge-time-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProjectTimeSummary, TimeEntryItem } from "@/lib/queries/time";
import { formatCurrency } from "@/lib/utils/format";
import { formatMinutes, minutesToValueCents } from "@/lib/validations/time";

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
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const unbilled = useMemo(
    () => entries.filter((e) => e.billable && e.endedAt && !e.chargeId),
    [entries],
  );
  // Seleção válida = só o que ainda está disponível (lista pode ter mudado)
  const validSelected = unbilled.filter((e) => selected.has(e.id));
  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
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
            <ChargeTimeButton projectId={projectId} projectName={projectName} hourlyRateCents={hourlyRateCents}
              today={today} entries={validSelected} onCharged={() => setSelected(new Set())} />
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

    </div>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChargeTimeButton } from "@/components/time/charge-time-button";
import { formatDate } from "@/lib/utils/format";
import { formatMinutes } from "@/lib/validations/time";

export function BillingPreviewSelection({ entries, projectId, projectName, hourlyRateCents, today }: {
  entries: { id: string; minutes: number; person: string; date: Date }[];
  projectId: string; projectName: string; hourlyRateCents: number | null; today: string;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = new Set(selected);
  const selectedEntries = entries.filter(e => chosen.has(e.id));
  const all = entries.length > 0 && selectedEntries.length === entries.length;
  return <div className="border-t pt-2">
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="ghost" onClick={() => setSelected(all ? [] : entries.map(e => e.id))}>
        {all ? "Limpar seleção" : "Selecionar a cobrar"}
      </Button>
      <ChargeTimeButton projectId={projectId} projectName={projectName} today={today} hourlyRateCents={hourlyRateCents}
        entries={selectedEntries} fromFinance onCharged={() => setSelected([])} />
    </div>
    <ul className="divide-y text-sm">{entries.map(entry =>
      <li key={entry.id}><label className="flex items-center gap-3 py-2">
        <input type="checkbox" checked={chosen.has(entry.id)} onChange={e => setSelected(
          e.target.checked ? [...selected, entry.id] : selected.filter(id => id !== entry.id))} />
        <span className="min-w-0 flex-1 wrap-anywhere">{entry.person} · {formatDate(entry.date)}</span>
        <span>{formatMinutes(entry.minutes)}</span>
      </label></li>)}</ul>
  </div>;
}

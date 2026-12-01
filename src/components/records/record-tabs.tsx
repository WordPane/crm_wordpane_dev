"use client";

import { useSearchParams } from "next/navigation";
import { useId, type ReactNode } from "react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useViewPreference } from "@/lib/use-view-preference";
import { cn } from "@/lib/utils";

type RecordTab = {
  id: string;
  label: string;
  badge?: number | string;
  secondary?: boolean;
};

export function RecordTabs({ tabs, label, initialTab, preferenceKey, hasExplicitTab, children }: {
  tabs: readonly RecordTab[];
  label: string;
  initialTab: string;
  preferenceKey?: string;
  hasExplicitTab?: boolean;
  children: ReactNode;
}) {
  const selectId = useId();
  const defaultTab = tabs[0]?.id ?? initialTab;
  const [stored, setStored] = useViewPreference(preferenceKey ?? "", defaultTab);
  const queryTab = useSearchParams().get("tab");
  const preferred = queryTab ?? (preferenceKey && !hasExplicitTab ? stored : initialTab);
  const active = tabs.some(tab => tab.id === preferred) ? preferred : defaultTab;
  const secondary = tabs.filter(tab => tab.secondary);

  function select(tab: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    url.hash = "";
    window.history.replaceState(null, "", url);
    if (preferenceKey) setStored(tab);
  }

  return (
    <Tabs value={active} onValueChange={select}>
      <TabsList layout="wrap" aria-label={label}>
        {tabs.map(tab => (
          <TabsTrigger key={tab.id} value={tab.id} className={cn(tab.secondary && active !== tab.id && "max-sm:hidden")}>
            {tab.label}
            {!!tab.badge && <span className="text-xs text-muted-foreground tabular-nums">{tab.badge}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
      {!!secondary.length && (
        <div className="sm:hidden">
          <label htmlFor={selectId} className="sr-only">Mais seções</label>
          <select id={selectId} className="h-8 w-full rounded-lg border border-input bg-card px-2.5 text-sm text-foreground"
            value={secondary.some(tab => tab.id === active) ? active : ""}
            onChange={event => select(event.target.value || defaultTab)}>
            <option value="">Mais seções</option>
            {secondary.map(tab => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
          </select>
        </div>
      )}
      {children}
    </Tabs>
  );
}

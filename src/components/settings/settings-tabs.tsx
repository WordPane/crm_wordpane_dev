"use client";

import { useState, type ReactNode } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type SettingsTab = {
  value: string;
  label: string;
  icon: ReactNode;
  description: string;
  content: ReactNode;
};

/**
 * Configurações em abas. A aba ativa fica na URL (?aba=vendas) para links
 * diretos, sem recarregar a página nem perder o que foi digitado.
 */
export function SettingsTabs({
  tabs,
  initial,
}: {
  tabs: SettingsTab[];
  initial: string;
}) {
  const [active, setActive] = useState(
    tabs.some((t) => t.value === initial) ? initial : tabs[0].value,
  );

  function change(value: string) {
    setActive(value);
    const url = new URL(window.location.href);
    url.searchParams.set("aba", value);
    window.history.replaceState(null, "", url);
  }

  return (
    <Tabs
      value={active}
      onValueChange={(v) => change(String(v))}
      className="gap-6 xl:flex-row! xl:items-start"
    >
      <TabsList
        aria-label="Seções de configurações"
        variant="line"
        className="h-auto! w-full justify-start gap-1 flex-wrap p-0 xl:sticky xl:top-20 xl:w-52 xl:shrink-0 xl:flex-col xl:flex-nowrap xl:items-stretch"
      >
        {tabs.map((t) => (
          <TabsTrigger
            key={t.value}
            value={t.value}
            className="h-9 flex-none justify-start gap-2 rounded-lg px-3 data-active:bg-primary/10! data-active:text-primary! xl:w-full after:hidden"
          >
            {t.icon}
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>

      {tabs.map((t) => (
        <TabsContent
          key={t.value}
          value={t.value}
          keepMounted
          className="min-w-0 space-y-6"
        >
          <p className="text-sm text-muted-foreground">{t.description}</p>
          {t.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}

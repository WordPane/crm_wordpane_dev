"use client";

import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useState } from "react";

import { visibleNavGroups } from "@/components/layout/admin-sidebar";
import { OPEN_SEARCH_EVENT } from "@/components/layout/search-palette";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { UserRole } from "@/lib/auth/types";

/** Tempo para a segunda tecla de uma sequência (G → D). */
const SEQUENCE_MS = 1200;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable ||
    !!target.closest("[role=dialog],[role=menu],[role=listbox]")
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1 font-mono text-[0.7rem] font-medium text-muted-foreground">
      {children}
    </kbd>
  );
}

/**
 * Atalhos globais do painel:
 * G + letra navega, / abre a busca, Shift+T troca o tema, ? mostra a ajuda.
 */
export function KeyboardShortcuts({ role, allowedModules }: { role: UserRole; allowedModules?: string[] | null }) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [helpOpen, setHelpOpen] = useState(false);
  const pendingG = useRef<number | null>(null);

  const navItems = useMemo(
    () =>
      visibleNavGroups(role, allowedModules)
        .flatMap((g) => g.items)
        .filter((i) => i.shortcut),
    [role, allowedModules],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;
      const key = event.key;

      // Segunda tecla da sequência G → letra
      if (pendingG.current !== null && Date.now() - pendingG.current < SEQUENCE_MS) {
        pendingG.current = null;
        const item = navItems.find((i) => i.shortcut === key.toUpperCase());
        if (item) {
          event.preventDefault();
          router.push(item.href);
        }
        return;
      }
      pendingG.current = null;

      if (key === "g" || key === "G") {
        pendingG.current = Date.now();
      } else if (key === "/") {
        event.preventDefault();
        window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
      } else if (key === "?") {
        event.preventDefault();
        setHelpOpen(true);
      } else if (key === "T" && event.shiftKey) {
        event.preventDefault();
        setTheme(resolvedTheme === "dark" ? "light" : "dark");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navItems, resolvedTheme, router, setTheme]);

  return (
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Atalhos de teclado</DialogTitle>
          <DialogDescription>Funcionam fora de campos de texto.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <p className="col-span-full text-xs font-semibold text-muted-foreground">Geral</p>
          <ShortcutRow keys={["⌘", "K"]} label="Buscar" />
          <ShortcutRow keys={["/"]} label="Buscar" />
          <ShortcutRow keys={["Shift", "T"]} label="Tema claro/escuro" />
          <ShortcutRow keys={["?"]} label="Esta ajuda" />
          <p className="col-span-full pt-2 text-xs font-semibold text-muted-foreground">
            Ir para
          </p>
          {navItems.map((item) => (
            <ShortcutRow key={item.href} keys={["G", item.shortcut!]} label={item.label} />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ShortcutRow({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex gap-1">
        {keys.map((k) => (
          <Kbd key={k}>{k}</Kbd>
        ))}
      </span>
    </div>
  );
}

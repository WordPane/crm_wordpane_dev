"use client";

import { BrandLogo } from "@/components/brand-logo";
import {
  Building2,
  CalendarDays,
  Contact,
  FileText,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Settings,
  Target,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useSidebar } from "@/components/layout/sidebar-context";
import type { UserRole } from "@/lib/auth/types";
import { type BrandConfig } from "@/lib/brand/config";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon; shortcut?: string };
type NavGroup = { label: string | null; items: NavItem[]; superOnly?: boolean };

/** Menu em grupos. `shortcut` = tecla após "G" (ver atalhos de teclado). */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, shortcut: "D" },
      { href: "/admin/agenda", label: "Agenda", icon: CalendarDays, shortcut: "A" },
    ],
  },
  {
    label: "Vendas",
    items: [
      { href: "/admin/vendas", label: "Funil de vendas", icon: Target, shortcut: "V" },
      { href: "/admin/orcamentos", label: "Orçamentos", icon: FileText, shortcut: "O" },
      { href: "/admin/clientes", label: "Clientes", icon: Building2, shortcut: "C" },
      { href: "/admin/contatos", label: "Contatos", icon: Contact, shortcut: "K" },
    ],
  },
  {
    label: "Entregas",
    items: [
      { href: "/admin/projetos", label: "Projetos", icon: FolderKanban, shortcut: "P" },
      { href: "/admin/tarefas", label: "Tarefas", icon: ListChecks, shortcut: "T" },
      { href: "/admin/demandas", label: "Demandas", icon: Inbox, shortcut: "M" },
    ],
  },
  {
    label: "Financeiro",
    items: [{ href: "/admin/financeiro", label: "Cobranças", icon: Wallet, shortcut: "F" }],
  },
  {
    label: "Administração",
    superOnly: true,
    items: [
      { href: "/admin/cadastros", label: "Cadastros", icon: UserPlus },
      { href: "/admin/equipe", label: "Equipe", icon: Users, shortcut: "E" },
      { href: "/admin/configuracoes", label: "Configurações", icon: Settings, shortcut: "S" },
    ],
  },
];

export function AdminSidebar({
  role,
  brand,
}: {
  role: UserRole;
  brand: BrandConfig;
}) {
  const pathname = usePathname();
  const { open, setOpen } = useSidebar();
  const groups = NAV_GROUPS.filter((g) => !g.superOnly || role === "super_admin");

  return (
    <>
      {/* Overlay para fechar ao clicar fora em telas pequenas */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "glass fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-sidebar-border transition-transform duration-200",
          "-translate-x-full lg:translate-x-0",
          open && "translate-x-0",
        )}
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="flex h-14 items-center border-b border-sidebar-border px-5">
          <BrandLogo brand={brand} className="h-7" />
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto p-3">
          {groups.map((group) => (
            <div key={group.label ?? "inicio"} className="space-y-0.5">
              {group.label && (
                <p className="px-3 pb-1 text-[0.7rem] font-semibold text-muted-foreground/70">
                  {group.label}
                </p>
              )}
              {group.items.map(({ href, label, icon: Icon, shortcut }) => {
                const active = pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    title={shortcut ? `${label} (G ${shortcut})` : label}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-sidebar-border p-4">
          <p className="text-[0.65rem] tracking-widest text-muted-foreground/50 uppercase">
            {brand.appName} · Admin
          </p>
        </div>
      </aside>
    </>
  );
}

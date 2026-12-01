"use client";

import {
  Building2,
  CalendarDays,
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
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useSidebar } from "@/components/layout/sidebar-context";
import type { UserRole } from "@/lib/auth/types";
import { brandAssetUrl, type BrandConfig } from "@/lib/brand/config";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/agenda", label: "Agenda", icon: CalendarDays },
  { href: "/admin/vendas", label: "Vendas", icon: Target },
  { href: "/admin/clientes", label: "Clientes", icon: Building2 },
  { href: "/admin/projetos", label: "Projetos", icon: FolderKanban },
  { href: "/admin/demandas", label: "Demandas", icon: Inbox },
  { href: "/admin/tarefas", label: "Tarefas", icon: ListChecks },
  { href: "/admin/orcamentos", label: "Orçamentos", icon: FileText },
  { href: "/admin/financeiro", label: "Financeiro", icon: Wallet },
] as const;

const SUPER_ONLY_ITEMS = [
  { href: "/admin/cadastros", label: "Cadastros", icon: UserPlus },
  { href: "/admin/equipe", label: "Equipe", icon: Users },
  { href: "/admin/configuracoes", label: "Configurações", icon: Settings },
] as const;

export function AdminSidebar({
  role,
  brand,
}: {
  role: UserRole;
  brand: BrandConfig;
}) {
  const pathname = usePathname();
  const { open, setOpen } = useSidebar();
  const items =
    role === "super_admin" ? [...NAV_ITEMS, ...SUPER_ONLY_ITEMS] : NAV_ITEMS;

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
        <div className="flex h-16 items-center border-b border-sidebar-border px-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={brandAssetUrl(brand, "logo")}
            alt={brand.appName}
            className="h-7 w-auto"
          />
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {items.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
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

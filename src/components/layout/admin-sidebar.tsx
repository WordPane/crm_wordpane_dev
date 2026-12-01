"use client";

import { hasTeamModule, teamModuleForPath } from "@/lib/access/team-modules";
import { SidebarFrame } from "@/components/layout/sidebar-frame";
import {
  BookOpen,
  Building2,
  CalendarDays,
  ChartColumn,
  Contact,
  FileText,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Receipt,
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

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  superOnly?: boolean;
};
type NavGroup = { label: string | null; items: NavItem[]; superOnly?: boolean };

/** Menu em grupos. `shortcut` = tecla após "G" (ver atalhos de teclado). */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { href: "/admin/dashboard", label: "Visão geral", icon: LayoutDashboard, shortcut: "D" },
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
    ],
  },
  {
    label: "Suporte",
    items: [
      { href: "/admin/demandas", label: "Demandas", icon: Inbox, shortcut: "M" },
      { href: "/admin/conhecimento", label: "Conhecimento", icon: BookOpen, shortcut: "B" },
    ],
  },
  {
    label: "Financeiro",
    items: [
      { href: "/admin/financeiro", label: "Cobranças", icon: Wallet, shortcut: "F" },
      {
        href: "/admin/financeiro/despesas",
        label: "Despesas",
        icon: Receipt,
        shortcut: "X",
        superOnly: true,
      },
      {
        href: "/admin/financeiro/relatorios",
        label: "Relatórios",
        icon: ChartColumn,
        shortcut: "R",
        superOnly: true,
      },
    ],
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

/** Grupos e itens visíveis para o papel (itens só de super admin filtrados). */
export function visibleNavGroups(role: UserRole, allowedModules?: string[] | null): NavGroup[] {
  const superAdmin = role === "super_admin";
  return NAV_GROUPS.filter((g) => !g.superOnly || superAdmin)
    .map((g) => ({ ...g, items: g.items.filter((item) => {
      const requiredModule = teamModuleForPath(item.href);
      return (!item.superOnly || superAdmin) && (!requiredModule || hasTeamModule({ role, allowedModules }, requiredModule));
    }) }))
    .filter((g) => g.items.length > 0);
}

export function AdminSidebar({
  role,
  allowedModules,
  brand,
}: {
  role: UserRole;
  allowedModules?: string[] | null;
  brand: BrandConfig;
}) {
  const pathname = usePathname();
  const { setOpen } = useSidebar();
  const groups = visibleNavGroups(role, allowedModules);
  // Item ativo = o de href mais específico que casa com a rota atual
  const activeHref = groups
    .flatMap((g) => g.items.map((i) => i.href))
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <SidebarFrame
      brand={brand}
      homeHref="/admin/dashboard"
      label="Navegação da equipe"
      footer={`${brand.appName} · Equipe`}
    >
      {groups.map((group) => (
        <div key={group.label ?? "inicio"} className="space-y-0.5">
          {group.label && (
            <p className="px-3 pb-1 text-[0.65rem] font-bold tracking-widest text-muted-foreground uppercase">
              {group.label}
            </p>
          )}
          {group.items.map(({ href, label, icon: Icon, shortcut }) => {
            const active = href === activeHref;
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                title={shortcut ? `${label} (G ${shortcut})` : label}
                className="sidebar-link"
                aria-current={active ? "page" : undefined}
              >
                <Icon className="size-4" />
                {label}
              </Link>
            );
          })}
        </div>
      ))}
    </SidebarFrame>
  );
}

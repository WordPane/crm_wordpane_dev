"use client";

import { SidebarFrame } from "@/components/layout/sidebar-frame";
import {
  CalendarDays,
  FileText,
  FolderKanban,
  Inbox,
  LifeBuoy,
  LayoutDashboard,
  Paperclip,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useSidebar } from "@/components/layout/sidebar-context";
import { type BrandConfig } from "@/lib/brand/config";

const NAV_ITEMS = [
  { href: "/portal/dashboard", label: "Início", icon: LayoutDashboard },
  { href: "/portal/agenda", label: "Agenda", icon: CalendarDays },
  { href: "/portal/projetos", label: "Projetos", icon: FolderKanban },
  { href: "/portal/demandas", label: "Demandas", icon: Inbox },
  { href: "/portal/ajuda", label: "Ajuda", icon: LifeBuoy },
  { href: "/portal/plano", label: "Manutenção", icon: ShieldCheck },
  { href: "/portal/orcamentos", label: "Orçamentos", icon: FileText },
  { href: "/portal/financeiro", label: "Financeiro", icon: Wallet },
  { href: "/portal/arquivos", label: "Arquivos", icon: Paperclip },
] as const;

// Item extra para o admin da empresa (depois de "Ajuda")
const USERS_NAV_ITEM = {
  href: "/portal/usuarios",
  label: "Usuários",
  icon: Users,
} as const;

export function PortalSidebar({
  companyName,
  canManageUsers,
  brand,
}: {
  companyName: string;
  canManageUsers: boolean;
  brand: BrandConfig;
}) {
  const pathname = usePathname();
  const { setOpen } = useSidebar();
  const items = canManageUsers
    ? [...NAV_ITEMS.slice(0, 5), USERS_NAV_ITEM, ...NAV_ITEMS.slice(5)]
    : [...NAV_ITEMS];

  return (
    <SidebarFrame
      brand={brand}
      homeHref="/portal/dashboard"
      label="Navegação do portal"
      footer={companyName}
    >
      <div className="space-y-0.5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="sidebar-link"
              aria-current={active ? "page" : undefined}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </div>
    </SidebarFrame>
  );
}

"use client";

import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";
import { useSidebar } from "@/components/layout/sidebar-context";
import { SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { BrandConfig } from "@/lib/brand/config";

export function SidebarFrame({
  brand,
  homeHref,
  label,
  children,
  footer,
}: {
  brand: BrandConfig;
  homeHref: string;
  label: string;
  children: React.ReactNode;
  footer: string;
}) {
  const { setOpen } = useSidebar();
  const contents = (
    <>
      <div className="flex h-16 shrink-0 items-center border-b border-sidebar-border px-5">
        <Link
          href={homeHref}
          onClick={() => setOpen(false)}
          aria-label={`${brand.appName} · Início`}
          className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sidebar-ring"
        >
          <BrandLogo brand={brand} className="h-7 max-w-40 object-contain" />
        </Link>
      </div>
      <nav aria-label={label} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-4">
        {children}
      </nav>
      <div title={footer} className="shrink-0 truncate border-t border-sidebar-border px-5 py-3.5 text-xs font-medium text-muted-foreground">
        {footer}
      </div>
    </>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        {contents}
      </aside>
      <SheetContent side="left" className="gap-0 bg-sidebar pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] data-[side=left]:w-[min(19rem,88vw)]">
        <SheetTitle className="sr-only">{label}</SheetTitle>
        {contents}
      </SheetContent>
    </>
  );
}

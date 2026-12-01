import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type StatCardProps = {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  /** Destaca em vermelho (algo pede atenção). */
  alert?: boolean;
  /** Destaca em verde (resultado positivo). */
  positive?: boolean;
  href?: string;
  /** Filtro aplicado (cartão funciona como atalho de filtro). */
  active?: boolean;
  /** Mantém a rolagem ao navegar (atalhos de filtro na mesma página). */
  keepScroll?: boolean;
};

/** Indicador compacto: rótulo e ícone em cima, valor grande, dica embaixo. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  alert = false,
  positive = false,
  href,
  active = false,
  keepScroll = false,
}: StatCardProps) {
  const body = (
    <div
      className={cn(
        "flex h-full flex-col gap-1 rounded-xl bg-card px-4 py-3.5 ring-1 ring-foreground/10 transition-colors",
        href && "hover:ring-primary/40",
        alert && "ring-[rgba(255,107,107,0.3)]",
        active && "bg-primary/5 ring-primary/60",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg",
            alert
              ? "bg-[rgba(255,107,107,0.1)] text-[#ff6b6b]"
              : "bg-primary/10 text-primary",
          )}
        >
          <Icon className="size-3.5" />
        </span>
      </div>
      <p
        className={cn(
          "truncate text-xl font-extrabold tabular-nums sm:text-2xl",
          alert && "text-[#ff6b6b]",
          positive && "text-primary",
        )}
      >
        {value}
      </p>
      {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  );

  if (!href) return body;
  return (
    <Link href={href} scroll={!keepScroll} className="block rounded-xl">
      {body}
    </Link>
  );
}

/** Grade de indicadores: 2 colunas no celular, 4 em telas largas. */
export function StatGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{children}</div>;
}

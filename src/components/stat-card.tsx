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
        "flex h-full min-w-0 flex-col gap-2 rounded-xl border border-border bg-card px-3.5 py-4 shadow-xs transition-colors sm:px-4",
        href && "hover:border-primary/50 hover:bg-primary/[0.025]",
        alert && "border-destructive/40",
        active && "border-primary/60 bg-primary/5",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs leading-snug font-semibold text-muted-foreground">{label}</p>
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg",
            alert
              ? "bg-destructive/10 text-destructive"
              : "bg-primary/10 text-primary",
          )}
        >
          <Icon className="size-3.5" />
        </span>
      </div>
      <p
        className={cn(
          "text-[clamp(1.1rem,2.25vw,1.55rem)] leading-tight font-bold tracking-tight wrap-anywhere tabular-nums",
          alert && "text-destructive",
          positive && "text-primary",
        )}
      >
        {value}
      </p>
      {hint && <p className="text-xs leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );

  if (!href) return body;
  return (
    <Link href={href} scroll={!keepScroll} className="block min-w-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      {body}
    </Link>
  );
}

/** Grade de indicadores: 2 colunas no celular, 4 em telas largas. */
export function StatGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{children}</div>;
}

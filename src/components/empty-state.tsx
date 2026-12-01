import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-2 px-5 py-8 text-center sm:py-11">
      <span className="mb-2 flex size-11 items-center justify-center rounded-xl border border-border bg-muted/70 text-muted-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      {children}
    </div>
  );
}

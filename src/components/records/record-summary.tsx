import type { ReactNode } from "react";

export function RecordSummary({ fields }: { fields: ReadonlyArray<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 rounded-xl border bg-card px-4 py-3 sm:grid-cols-4">
      {fields.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 text-sm font-medium wrap-anywhere text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

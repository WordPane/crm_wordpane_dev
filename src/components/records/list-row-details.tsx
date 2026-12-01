import type { ReactNode } from "react";

import { TableCell } from "@/components/ui/table";
import styles from "./list-columns.module.css";

export function ListRowDetails({ details }: { details: ReadonlyArray<{ label: string; value: ReactNode }> }) {
  if (!details.length) return null;

  return (
    <TableCell label="Detalhes da linha" className={`${styles.mobileDetails} [&>span]:hidden`}>
      <details className="border-t pt-2">
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
          Ver detalhes
        </summary>
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
          {details.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="mb-0.5 text-xs text-muted-foreground">{label}</dt>
              <dd className="wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
      </details>
    </TableCell>
  );
}

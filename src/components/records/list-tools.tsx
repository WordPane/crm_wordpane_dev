"use client";

import { Columns3, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function ListTools({ filters, columns }: { filters: ReactNode; columns: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div className="min-w-0">{filters}</div>
      <div className="justify-self-start sm:justify-self-end">{columns}</div>
    </div>
  );
}

export function ColumnMenu<Id extends string>({
  available, selected, title, required, isDefault, onToggle, onReset,
}: {
  available: ReadonlyArray<{ id: Id; label: string }>;
  selected: readonly Id[];
  title: string;
  required: string;
  isDefault: boolean;
  onToggle: (id: Id, checked: boolean) => void;
  onReset: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm"><Columns3 />Colunas</Button>} />
      <DropdownMenuContent align="end" aria-label={title} className="w-52">
        <DropdownMenuCheckboxItem checked disabled>{required} (fixa)</DropdownMenuCheckboxItem>
        {available.map(({ id, label }) => (
          <DropdownMenuCheckboxItem
            key={id}
            checked={selected.includes(id)}
            onCheckedChange={(checked) => onToggle(id, checked)}
            closeOnClick={false}
          >
            {label}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={isDefault} onClick={onReset}>
          <RotateCcw />Restaurar padrão
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

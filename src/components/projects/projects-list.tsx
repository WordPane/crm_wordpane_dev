"use client";

import { Columns3, RotateCcw } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, type ComponentProps, type ReactNode } from "react";

import { ProjectsTable } from "@/components/projects/projects-table";
import { SavedViews } from "@/components/tasks/saved-views";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  decodeProjectColumns, encodeProjectColumns, PROJECT_COLUMNS, type ProjectColumnId,
} from "@/lib/project-columns";
import { useViewPreference } from "@/lib/use-view-preference";

type ProjectsListProps = {
  items: ComponentProps<typeof ProjectsTable>["items"];
  userId: string;
  portal?: boolean;
  savedViews?: ComponentProps<typeof SavedViews>["views"];
  filters: ReactNode;
  emptyState: ReactNode;
};

export function ProjectsList({ items, userId, portal = false, savedViews, filters, emptyState }: ProjectsListProps) {
  const available = PROJECT_COLUMNS.filter(({ id }) => !portal || id !== "empresa");
  const defaultColumns = encodeProjectColumns(available.map(({ id }) => id));
  const [stored, setStored] = useViewPreference<string>(
    `projetos:colunas:${portal ? "portal" : "admin"}:${userId}`,
    defaultColumns,
  );
  const requested = useSearchParams().get("colunas");
  const selected = decodeProjectColumns(requested ?? stored).filter((id) => !portal || id !== "empresa");
  const selection = encodeProjectColumns(selected);
  const requestedSelection = requested === null ? null : selection;

  // Ao abrir uma visualização, memorize suas colunas uma vez, inclusive entre abas.
  useEffect(() => {
    if (requestedSelection !== null) setStored(requestedSelection);
  }, [requestedSelection, setStored]);

  function changeColumns(ids: readonly ProjectColumnId[]) {
    const value = encodeProjectColumns(ids);
    const url = new URL(window.location.href);
    url.searchParams.set("colunas", value);
    window.history.replaceState(null, "", url);
  }

  function toggleColumn(id: ProjectColumnId, checked: boolean) {
    const current = decodeProjectColumns(new URLSearchParams(window.location.search).get("colunas") ?? stored);
    const next = available.filter((column) => column.id === id ? checked : current.includes(column.id));
    changeColumns(next.map((column) => column.id));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {savedViews && <SavedViews entity="projetos" views={savedViews} extraFilters={{ colunas: selection }} />}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="outline" size="sm" className="ml-auto"><Columns3 />Colunas</Button>}
          />
          <DropdownMenuContent align="end" aria-label="Colunas de projetos" className="w-52">
            <DropdownMenuCheckboxItem checked disabled>Projeto (fixa)</DropdownMenuCheckboxItem>
            {available.map(({ id, label }) => (
              <DropdownMenuCheckboxItem
                key={id}
                checked={selected.includes(id)}
                onCheckedChange={(checked) => toggleColumn(id, checked)}
                closeOnClick={false}
              >
                {label}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={selection === defaultColumns}
              onClick={() => changeColumns(available.map(({ id }) => id))}
            >
              <RotateCcw />Restaurar padrão
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {filters}
      {items.length ? (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
          <ProjectsTable
            items={items}
            visibleColumns={selected}
            showCompany={!portal}
            hrefBase={portal ? "/portal/projetos" : "/admin/projetos"}
          />
        </div>
      ) : emptyState}
    </div>
  );
}

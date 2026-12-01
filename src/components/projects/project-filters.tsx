"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { StatusInfo } from "@/lib/queries/projects";

type SelectOption = { id: string; name: string };

const ALL = "__all__";

/** Filtros da lista de projetos — sincronizados com searchParams (q, status, empresa). */
export function ProjectFilters({
  search,
  statusId,
  companyId,
  showDone,
  statuses,
  companies,
}: {
  search: string;
  statusId: string;
  companyId?: string;
  showDone: boolean;
  statuses: StatusInfo[];
  /** Quando omitido, o filtro de empresa não é exibido (portal do cliente). */
  companies?: SelectOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [initialSearch] = useState(search);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const submitted = useRef<string[]>([]);

  function updateParam(key: string, paramValue: string) {
    const params = new URLSearchParams(window.location.search);
    if (paramValue) params.set(key, paramValue);
    else params.delete(key);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function scheduleSearch(value: string) {
    clearTimeout(timer.current);
    const next = value.trim();
    timer.current = setTimeout(() => {
      const current = new URLSearchParams(window.location.search).get("q") ?? "";
      if (next === (submitted.current.at(-1) ?? current)) return;
      submitted.current.push(next);
      updateParam("q", next);
    }, 350);
  }

  useEffect(() => {
    // Uma resposta da própria busca pode chegar enquanto a pessoa continua digitando.
    const acknowledged = submitted.current.lastIndexOf(search);
    if (acknowledged !== -1) {
      submitted.current.splice(0, acknowledged + 1);
      return;
    }
    submitted.current = [];
    clearTimeout(timer.current);
    if (input.current && input.current.value !== search) {
      input.current.value = search;
    }
  }, [search]);

  useEffect(() => {
    function restoreFromHistory() {
      clearTimeout(timer.current);
      submitted.current = [];
      if (input.current) {
        input.current.value = new URLSearchParams(window.location.search).get("q") ?? "";
      }
    }
    window.addEventListener("popstate", restoreFromHistory);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("popstate", restoreFromHistory);
    };
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative w-full max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={input}
          defaultValue={initialSearch}
          onChange={(e) => scheduleSearch(e.target.value)}
          placeholder="Buscar por nome do projeto..."
          className="bg-card dark:bg-white/[0.03] pl-9"
          aria-label="Buscar projetos"
        />
      </div>

      <Select
        value={statusId || ALL}
        onValueChange={(v) => updateParam("status", !v || v === ALL ? "" : v)}
      >
        <SelectTrigger aria-label="Filtrar por status">
          <SelectValue placeholder="Status">
            {(value: string | null) =>
              !value || value === ALL
                ? "Todos os status"
                : (statuses.find((s) => s.id === value)?.name ?? "Status")
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Todos os status</SelectItem>
          {statuses.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {companies && (
        <Select
          value={companyId || ALL}
          onValueChange={(v) => updateParam("empresa", !v || v === ALL ? "" : v)}
        >
          <SelectTrigger aria-label="Filtrar por empresa">
            <SelectValue placeholder="Empresa">
              {(value: string | null) =>
                !value || value === ALL
                  ? "Todas as empresas"
                  : (companies.find((c) => c.id === value)?.name ?? "Empresa")
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as empresas</SelectItem>
            {companies.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <label className="flex w-full items-center gap-2 text-sm text-muted-foreground sm:ml-auto sm:w-auto">
        <Checkbox
          checked={showDone}
          onCheckedChange={(checked) =>
            updateParam("concluidas", checked ? "sim" : "")
          }
        />
        Mostrar concluídos
      </label>
    </div>
  );
}

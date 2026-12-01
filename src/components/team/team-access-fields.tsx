"use client";

import { useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { teamModuleIds, teamModuleLabels, type TeamModule } from "@/lib/access/team-modules";
import type { CompanySelectItem } from "@/lib/queries/team";
import type { TeamAccessValues } from "@/lib/validations/user";

const modeLabels = {
  all: "Todos os clientes, com exceções",
  selected: "Somente clientes selecionados",
  legacy: "Vínculos atuais de clientes e projetos",
};

export function TeamAccessFields({ companies, allowLegacy, access, onChange }: {
  companies: CompanySelectItem[];
  allowLegacy: boolean;
  access: TeamAccessValues;
  onChange: (access: TeamAccessValues) => void;
}) {
  const [filter, setFilter] = useState("");
  const [previousIds, setPreviousIds] = useState<string[]>([]);
  const otherMode = access.companyMode === "all";
  const matches = companies.filter(c => c.name.toLocaleLowerCase("pt-BR").includes(filter.trim().toLocaleLowerCase("pt-BR")));
  function setMode(mode: TeamAccessValues["companyMode"] | null) {
    if (!mode || mode === access.companyMode) return;
    // Não transforme uma lista de clientes permitidos em exceções ou vice-versa.
    const switchingList = (mode === "all") !== otherMode;
    if (switchingList) setPreviousIds(access.companyIds);
    onChange({ ...access, companyMode: mode, companyIds: switchingList ? previousIds : access.companyIds });
    setFilter("");
  }
  function setModule(id: TeamModule, checked: boolean) {
    const selected = new Set(access.allowedModules ?? teamModuleIds);
    if (checked) selected.add(id);
    else selected.delete(id);
    onChange({ ...access, allowedModules: teamModuleIds.filter(module => selected.has(module)) });
  }

  return (
    <div className="space-y-5">
      <fieldset className="space-y-2.5">
        <legend className="text-sm font-semibold">Acesso a clientes</legend>
        <Select value={access.companyMode} onValueChange={setMode}>
          <SelectTrigger aria-label="Acesso a clientes" className="w-full"><SelectValue>{modeLabels[access.companyMode]}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="selected">{modeLabels.selected}</SelectItem>
            <SelectItem value="all">{modeLabels.all}</SelectItem>
            {allowLegacy && <SelectItem value="legacy">{modeLabels.legacy}</SelectItem>}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {otherMode
            ? "Clientes atuais e futuros ficam disponíveis. Marque os clientes que deseja excluir do acesso."
            : access.companyMode === "legacy"
              ? "Mantém as regras anteriores de empresas atribuídas, participação em projetos e registros comerciais próprios."
              : "O membro terá acesso aos dados dos clientes marcados abaixo."}
        </p>
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="tm-company-search">{otherMode ? "Clientes excluídos" : "Clientes permitidos"}</Label>
            <span className="text-xs tabular-nums text-muted-foreground">{access.companyIds.length} de {companies.length}</span>
          </div>
          <Input id="tm-company-search" type="search" placeholder="Buscar cliente..." value={filter} onChange={e => setFilter(e.target.value)} />
          <div className="max-h-40 overflow-y-auto">
            {matches.length === 0 && <p className="py-1 text-xs text-muted-foreground">Nenhum cliente encontrado.</p>}
            {matches.map(company => (
              <label key={company.id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1.5 text-sm hover:bg-muted">
                <Checkbox
                  checked={access.companyIds.includes(company.id)}
                  onCheckedChange={checked => onChange({
                    ...access,
                    companyIds: checked ? [...access.companyIds, company.id] : access.companyIds.filter(id => id !== company.id),
                  })}
                />
                <span className="min-w-0 break-words">{company.name}</span>
              </label>
            ))}
          </div>
        </div>
      </fieldset>
      <fieldset className="space-y-2.5">
        <legend className="text-sm font-semibold">Acesso a módulos</legend>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={access.allowedModules === null} onCheckedChange={checked => onChange({
            ...access, allowedModules: checked ? null : [...teamModuleIds],
          })} />
          Liberar todos os módulos da equipe
        </label>
        {access.allowedModules !== null && (
          <div className="grid gap-1 rounded-lg border p-2 sm:grid-cols-2">
            {teamModuleIds.map(id => (
              <label key={id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1.5 text-sm hover:bg-muted">
                <Checkbox checked={access.allowedModules?.includes(id)} onCheckedChange={checked => setModule(id, checked === true)} />
                {teamModuleLabels[id]}
              </label>
            ))}
          </div>
        )}
      </fieldset>
    </div>
  );
}

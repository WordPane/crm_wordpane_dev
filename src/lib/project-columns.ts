export const PROJECT_COLUMNS = [
  { id: "empresa", label: "Empresa" },
  { id: "tipo", label: "Tipo" },
  { id: "status", label: "Status" },
  { id: "prioridade", label: "Prioridade" },
  { id: "responsavel", label: "Responsável" },
  { id: "prazo", label: "Prazo" },
  { id: "progresso", label: "Progresso" },
] as const;

export type ProjectColumnId = (typeof PROJECT_COLUMNS)[number]["id"];

const columnIds = PROJECT_COLUMNS.map(({ id }) => id);

export function decodeProjectColumns(value: string | null | undefined): ProjectColumnId[] {
  if (value == null) return [...columnIds];
  if (value.trim() === "nenhuma") return [];

  const requested = new Set(value.split(",").map((id) => id.trim()));
  const selected = columnIds.filter((id) => requested.has(id));
  return selected.length ? selected : [...columnIds];
}

export function encodeProjectColumns(ids: readonly ProjectColumnId[]): string {
  return columnIds.filter((id) => ids.includes(id)).join(",") || "nenhuma";
}

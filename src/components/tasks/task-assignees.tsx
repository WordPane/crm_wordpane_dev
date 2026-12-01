"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Person = { id: string; name: string };

export function TaskAssigneeSelect({
  options, value, onChange, disabled, assigned = [],
}: {
  options: Person[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  assigned?: Person[];
}) {
  const id = useId();
  // Permite retirar uma atribuição histórica após a revogação do acesso.
  const unavailable = assigned.filter(person =>
    value.includes(person.id) && !options.some(option => option.id === person.id),
  );
  const names = [...options, ...unavailable]
    .filter(person => value.includes(person.id)).map(person => person.name).join(", ");

  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>Responsáveis</Label>
      <Select<string, true> multiple value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="w-full min-w-0" title={names}>
          <SelectValue className="min-w-0"><span className="truncate">{names || "Sem responsável"}</span></SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {options.map(person => <SelectItem key={person.id} value={person.id}>{person.name}</SelectItem>)}
          {unavailable.map(person => <SelectItem key={person.id} value={person.id}>{person.name} (sem acesso atual)</SelectItem>)}
          {!options.length && !unavailable.length && <p className="p-2 text-sm text-muted-foreground">Nenhum membro com acesso a estas tarefas.</p>}
        </SelectContent>
      </Select>
    </div>
  );
}

export function TaskAssigneeEditor({ assignees, options, onSave }: {
  assignees: Person[];
  options: Person[];
  onSave: (ids: string[], expectedIds: string[]) => Promise<{ success: true } | { error: string }>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<{ ids: string[]; original: string[] } | null>(null);
  const savedIds = assignees.map(person => person.id);

  function select(ids: string[]) {
    const original = draft?.original ?? savedIds;
    const changed = ids.length !== original.length || ids.some(id => !original.includes(id));
    setDraft(changed ? { ids, original } : null);
  }

  function save() {
    if (!draft) return;
    startTransition(async () => {
      const result = await onSave(draft.ids, draft.original);
      if ("error" in result) { toast.error(result.error); return; }
      setDraft(null);
      toast.success("Responsáveis atualizados.");
      router.refresh();
    });
  }

  return (
    <div className="min-w-0 space-y-2">
      <TaskAssigneeSelect value={draft?.ids ?? savedIds} onChange={select}
        assigned={assignees} options={options} disabled={pending} />
      {draft && <div className="flex flex-wrap gap-2">
        <Button size="sm" type="button" disabled={pending} onClick={save}>Salvar responsáveis</Button>
        <Button size="sm" type="button" variant="ghost" disabled={pending} onClick={() => setDraft(null)}>Cancelar</Button>
      </div>}
    </div>
  );
}

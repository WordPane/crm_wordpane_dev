"use client";

import { Check, Loader2, Plus, Tag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { TagChips } from "@/components/tags/tag-chips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { TagItem } from "@/lib/queries/tags";
import { cn } from "@/lib/utils";
import { TAG_COLORS } from "@/lib/validations/contact";
import { createTag } from "@/server/actions/tags";
import type { ActionResult } from "@/server/actions/utils";

/**
 * Etiquetas de um item com edição inline: marca/desmarca as existentes
 * e cria uma nova digitando o nome. Salva a cada alteração.
 */
export function TagPicker({
  value,
  allTags,
  onSave,
  className,
  size = "sm",
}: {
  value: TagItem[];
  allTags: TagItem[];
  onSave: (tagIds: string[]) => Promise<ActionResult>;
  className?: string;
  size?: "sm" | "xs";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // Seleção local para resposta imediata; o servidor confirma em seguida
  const [selected, setSelected] = useState<TagItem[]>(value);
  // Sincroniza quando o servidor devolve outras etiquetas (após refresh)
  const valueKey = value.map((t) => t.id).join(",");
  const [syncedKey, setSyncedKey] = useState(valueKey);
  if (valueKey !== syncedKey) {
    setSyncedKey(valueKey);
    setSelected(value);
  }
  const [created, setCreated] = useState<TagItem[]>([]);
  const [pending, startTransition] = useTransition();

  const known = [...allTags, ...created.filter((c) => !allTags.some((t) => t.id === c.id))];
  const term = query.trim().toLowerCase();
  const filtered = known.filter((t) => t.name.toLowerCase().includes(term));
  const exact = known.some((t) => t.name.toLowerCase() === term);
  const selectedIds = new Set(selected.map((t) => t.id));

  function save(next: TagItem[]) {
    const previous = selected;
    setSelected(next);
    startTransition(async () => {
      const result = await onSave(next.map((t) => t.id));
      if ("error" in result) {
        setSelected(previous);
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  function toggle(tag: TagItem) {
    save(
      selectedIds.has(tag.id)
        ? selected.filter((t) => t.id !== tag.id)
        : [...selected, tag].sort((a, b) => a.name.localeCompare(b.name)),
    );
  }

  function create() {
    const name = query.trim();
    if (!name) return;
    const color = TAG_COLORS[known.length % TAG_COLORS.length];
    startTransition(async () => {
      const result = await createTag({ name, color });
      if ("error" in result || !result.id) {
        toast.error("error" in result ? result.error : "Não foi possível criar.");
        return;
      }
      const tag = { id: result.id, name, color };
      setCreated((list) => [...list, tag]);
      setQuery("");
      const next = [...selected, tag].sort((a, b) => a.name.localeCompare(b.name));
      setSelected(next);
      const saved = await onSave(next.map((t) => t.id));
      if ("error" in saved) toast.error(saved.error);
      router.refresh();
    });
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      <TagChips tags={selected} />
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
      >
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size={size === "xs" ? "xs" : "sm"}
              className="h-6 gap-1 px-1.5 text-xs text-muted-foreground"
              aria-label="Editar etiquetas"
            />
          }
        >
          {pending ? <Loader2 className="size-3 animate-spin" /> : <Tag className="size-3" />}
          {selected.length === 0 ? "Etiquetas" : "Editar"}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 gap-2 p-2">
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const first = filtered[0];
                if (term && !exact) create();
                else if (first) toggle(first);
              }
            }}
            placeholder="Buscar ou criar etiqueta…"
            className="h-8"
            maxLength={40}
          />
          <div className="max-h-56 overflow-y-auto">
            {filtered.map((tag) => {
              const checked = selectedIds.has(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  disabled={pending}
                  onClick={() => toggle(tag)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tag.color }}
                  />
                  <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                  {checked && <Check className="size-4 text-primary" />}
                </button>
              );
            })}
            {filtered.length === 0 && !term && (
              <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                Nenhuma etiqueta ainda. Digite um nome para criar.
              </p>
            )}
            {term && !exact && (
              <button
                type="button"
                disabled={pending}
                onClick={create}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-primary hover:bg-muted"
              >
                <Plus className="size-4" />
                <span className="truncate">Criar “{query.trim()}”</span>
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

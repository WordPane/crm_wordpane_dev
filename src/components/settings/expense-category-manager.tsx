"use client";

import { Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ExpenseCategoryWithUsage } from "@/lib/queries/expenses";
import { cn } from "@/lib/utils";
import { TAG_COLORS } from "@/lib/validations/contact";
import {
  createExpenseCategory as createTag,
  deleteExpenseCategory as deleteTag,
  updateExpenseCategory as updateTag,
} from "@/server/actions/expenses";

function ColorDots({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Cor">
      {TAG_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          aria-label={color}
          onClick={() => onChange(color)}
          className={cn(
            "size-5 rounded-full ring-offset-2 ring-offset-card transition",
            value === color && "ring-2 ring-foreground/60",
          )}
          style={{ backgroundColor: color }}
        />
      ))}
    </div>
  );
}

/** Categorias de despesa (aba Financeiro). */
export function ExpenseCategoryManager({ tags }: { tags: ExpenseCategoryWithUsage[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(TAG_COLORS[tags.length % TAG_COLORS.length]);
  const [editing, setEditing] = useState<{ id: string; name: string; color: string } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<ExpenseCategoryWithUsage | null>(null);

  function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    startTransition(async () => {
      const result = await createTag({ name, color });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setName("");
      setColor(TAG_COLORS[(tags.length + 1) % TAG_COLORS.length]);
      router.refresh();
    });
  }

  function saveEdit() {
    if (!editing) return;
    startTransition(async () => {
      const result = await updateTag(editing.id, editing);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setEditing(null);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Categorias de despesa</CardTitle>
        <CardDescription>
          Agrupam as despesas nos relatórios financeiros.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={create} className="flex flex-wrap items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nova categoria"
            maxLength={60}
            className="w-48"
            aria-label="Nome da nova categoria"
          />
          <ColorDots value={color} onChange={setColor} />
          <Button type="submit" size="sm" disabled={pending || !name.trim()}>
            {pending ? <Loader2 className="animate-spin" /> : <Plus />}
            Adicionar
          </Button>
        </form>

        {tags.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Nenhuma categoria cadastrada.
          </p>
        ) : (
          <ul className="divide-y divide-border/70">
            {tags.map((tag) =>
              editing?.id === tag.id ? (
                <li key={tag.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Input
                    autoFocus
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveEdit();
                      if (e.key === "Escape") setEditing(null);
                    }}
                    maxLength={60}
                    className="h-8 w-48"
                    aria-label="Nome da categoria"
                  />
                  <ColorDots
                    value={editing.color}
                    onChange={(c) => setEditing({ ...editing, color: c })}
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Salvar"
                    disabled={pending}
                    onClick={saveEdit}
                  >
                    <Check />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Cancelar"
                    onClick={() => setEditing(null)}
                  >
                    <X />
                  </Button>
                </li>
              ) : (
                <li key={tag.id} className="flex items-center gap-3 py-2">
                  <span className="inline-flex min-w-0 max-w-56 items-center gap-1.5 text-sm">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                    <span className="truncate">{tag.name}</span>
                  </span>
                  <span className="flex-1 text-xs text-muted-foreground">
                    {tag.expenseCount} {tag.expenseCount === 1 ? "despesa" : "despesas"}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Editar ${tag.name}`}
                    onClick={() => setEditing({ id: tag.id, name: tag.name, color: tag.color })}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Excluir ${tag.name}`}
                    onClick={() => setDeleting(tag)}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ),
            )}
          </ul>
        )}
      </CardContent>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Excluir categoria"
        description={`Excluir "${deleting?.name}"? ${deleting?.expenseCount ?? 0} despesa(s) ficam sem categoria.`}
        onConfirm={async () => {
          if (!deleting) return null;
          const result = await deleteTag(deleting.id);
          if ("error" in result) return result.error;
          toast.success("Categoria excluída.");
          router.refresh();
          return null;
        }}
      />
    </Card>
  );
}

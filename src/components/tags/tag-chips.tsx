import type { TagItem } from "@/lib/queries/tags";
import { cn } from "@/lib/utils";

/** Etiqueta: fundo na cor da etiqueta, texto neutro (legível nos dois temas). */
export function TagChip({ tag, className }: { tag: TagItem; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 max-w-[min(100%,10rem)] items-center gap-1 rounded-md border px-1.5 py-px text-[0.7rem] leading-4 font-medium text-foreground/85",
        className,
      )}
      style={{ backgroundColor: `${tag.color}1f`, borderColor: `${tag.color}59` }}
      title={tag.name}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
      <span className="whitespace-normal wrap-anywhere">{tag.name}</span>
    </span>
  );
}

export function TagChips({
  tags,
  max,
  className,
}: {
  tags: TagItem[];
  /** Mostra no máximo N e um "+X" para o restante. */
  max?: number;
  className?: string;
}) {
  if (tags.length === 0) return null;
  const shown = max ? tags.slice(0, max) : tags;
  const rest = tags.length - shown.length;
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {shown.map((tag) => (
        <TagChip key={tag.id} tag={tag} />
      ))}
      {rest > 0 && (
        <span
          className="text-[0.7rem] text-muted-foreground"
          title={tags.slice(shown.length).map((t) => t.name).join(", ")}
        >
          +{rest}
        </span>
      )}
    </div>
  );
}

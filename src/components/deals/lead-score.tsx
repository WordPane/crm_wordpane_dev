import { Flame, Snowflake, Thermometer } from "lucide-react";

import { leadScoreLabels, type LeadScore } from "@/lib/deals/score";
import { cn } from "@/lib/utils";

const levelStyles = {
  quente: "bg-red-500/10 text-red-700 ring-red-500/25 dark:text-red-300",
  morno: "bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-300",
  frio: "bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300",
} as const;

const levelIcons = { quente: Flame, morno: Thermometer, frio: Snowflake } as const;

function reasonsTitle(score: LeadScore): string {
  return [
    `Pontuação ${score.score}/100 (${leadScoreLabels[score.level].toLowerCase()})`,
    ...score.reasons.map((r) => `${r.points > 0 ? "+" : ""}${r.points} ${r.label}`),
  ].join("\n");
}

/** Selo compacto (cartão/tabela): ícone + pontos; motivos no title. */
export function LeadScoreBadge({
  score,
  className,
}: {
  score: LeadScore;
  className?: string;
}) {
  const Icon = levelIcons[score.level];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md px-1.5 py-px text-[0.7rem] font-semibold tabular-nums ring-1",
        levelStyles[score.level],
        className,
      )}
      title={reasonsTitle(score)}
      aria-label={`Pontuação do lead: ${score.score} de 100, ${leadScoreLabels[score.level]}`}
    >
      <Icon className="size-3" />
      {score.score}
    </span>
  );
}

/** Pontuação com barra e a lista de motivos (painel e página do lead). */
export function LeadScoreDetail({ score }: { score: LeadScore }) {
  const Icon = levelIcons[score.level];
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-sm font-semibold ring-1",
            levelStyles[score.level],
          )}
        >
          <Icon className="size-4" />
          {leadScoreLabels[score.level]}
        </span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "h-full rounded-full",
              score.level === "quente"
                ? "bg-red-500"
                : score.level === "morno"
                  ? "bg-amber-500"
                  : "bg-sky-500",
            )}
            style={{ width: `${score.score}%` }}
          />
        </div>
        <span className="text-sm font-semibold tabular-nums">{score.score}</span>
      </div>
      <ul className="space-y-1 text-xs">
        {score.reasons.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">{r.label}</span>
            <span
              className={cn(
                "font-medium tabular-nums",
                r.points > 0 ? "text-green-700 dark:text-green-300" : "text-destructive",
              )}
            >
              {r.points > 0 ? "+" : ""}
              {r.points}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

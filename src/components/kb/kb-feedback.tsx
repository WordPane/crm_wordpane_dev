"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { voteKbArticle } from "@/server/actions/support";

/** "Este artigo ajudou?" — um voto por visita. */
export function KbFeedback({ articleId }: { articleId: string }) {
  const [voted, setVoted] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();

  function vote(helpful: boolean) {
    startTransition(async () => {
      const result = await voteKbArticle(articleId, helpful);
      if (!("error" in result)) setVoted(helpful);
    });
  }

  if (voted !== null) {
    return (
      <p className="text-sm text-muted-foreground">
        {voted
          ? "Que bom que ajudou. Obrigado pelo retorno!"
          : "Obrigado pelo retorno. Se ainda precisar, abra uma demanda que a equipe te ajuda."}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-sm font-medium">Este artigo ajudou?</span>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => vote(true)}>
        <ThumbsUp />
        Sim
      </Button>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => vote(false)}>
        <ThumbsDown />
        Não
      </Button>
    </div>
  );
}

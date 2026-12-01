"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { recordKbRead } from "@/server/actions/support";

export function KbFeedback({ articleId, initialVote }: { articleId: string; initialVote: boolean | null }) {
  const [voted, setVoted] = useState<boolean | null>(initialVote);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    void recordKbRead(articleId, null);
  }, [articleId]);

  function vote(helpful: boolean) {
    startTransition(async () => {
      const result = await recordKbRead(articleId, helpful);
      if ("error" in result) toast.error(result.error);
      else setVoted(helpful);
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

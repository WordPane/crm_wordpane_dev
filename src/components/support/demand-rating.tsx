"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { rateDemand } from "@/server/actions/support";

export function DemandRating({
  id,
  rating,
}: {
  id: string;
  rating: number | null;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Avaliação do atendimento</h2>
      {rating !== null ? (
        <p className="text-sm text-muted-foreground">
          Avaliação da empresa: {rating} de 5. Obrigado pelo retorno!
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Como foi o atendimento? Escolha de 1 (muito ruim) a 5 (excelente).
          </p>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <Button
                key={value}
                variant="outline"
                size="sm"
                disabled={pending}
                aria-label={`Avaliar com nota ${value}`}
                onClick={() => {
                  startTransition(async () => {
                    const result = await rateDemand(id, value);
                    if ("error" in result) toast.error(result.error);
                    else toast.success("Avaliação registrada.");
                  });
                }}
              >
                {value}
              </Button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

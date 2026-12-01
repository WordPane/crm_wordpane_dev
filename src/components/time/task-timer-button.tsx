"use client";

import { Loader2, Play, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { formatElapsed, useNowSeconds } from "@/components/time/use-now";
import { Button } from "@/components/ui/button";
import { startTimer, stopTimer } from "@/server/actions/time";

/** Iniciar/parar o cronômetro de uma tarefa. */
export function TaskTimerButton({
  taskId,
  runningStartedAt,
  size = "sm",
}: {
  taskId: string;
  /** ISO do início quando o cronômetro da pessoa está nesta tarefa. */
  runningStartedAt: string | null;
  size?: "sm" | "icon-xs";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const now = useNowSeconds();
  const running = runningStartedAt !== null;

  function toggle() {
    startTransition(async () => {
      const result = running ? await stopTimer() : await startTimer(taskId);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      if (running) toast.success("Tempo registrado.");
      router.refresh();
    });
  }

  const elapsed =
    running && now
      ? formatElapsed(now - Math.floor(new Date(runningStartedAt).getTime() / 1000))
      : null;

  if (size === "icon-xs") {
    return (
      <Button
        size="icon-xs"
        variant={running ? "secondary" : "ghost"}
        aria-label={running ? "Parar cronômetro" : "Iniciar cronômetro"}
        title={running ? "Parar cronômetro" : "Iniciar cronômetro"}
        disabled={pending}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {pending ? (
          <Loader2 className="animate-spin" />
        ) : running ? (
          <Square className="fill-current text-primary" />
        ) : (
          <Play />
        )}
      </Button>
    );
  }

  return (
    <Button
      size="sm"
      variant={running ? "secondary" : "outline"}
      disabled={pending}
      onClick={toggle}
    >
      {pending ? (
        <Loader2 className="animate-spin" />
      ) : running ? (
        <Square className="fill-current text-primary" />
      ) : (
        <Play />
      )}
      {running ? (
        <>
          Parar <span className="font-mono tabular-nums">{elapsed ?? "…"}</span>
        </>
      ) : (
        "Iniciar cronômetro"
      )}
    </Button>
  );
}

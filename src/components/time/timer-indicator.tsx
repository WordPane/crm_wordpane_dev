"use client";

import { Loader2, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { formatElapsed, useNowSeconds } from "@/components/time/use-now";
import { Button } from "@/components/ui/button";
import { stopTimer } from "@/server/actions/time";

export type TimerIndicatorData = {
  startedAt: string;
  taskId: string | null;
  taskTitle: string | null;
  projectId: string;
  projectName: string;
};

/** Cronômetro em andamento no topo do painel: tempo corrido + parar. */
export function TimerIndicator({ timer }: { timer: TimerIndicatorData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const now = useNowSeconds();
  const started = Math.floor(new Date(timer.startedAt).getTime() / 1000);
  const label = timer.taskTitle ?? timer.projectName;
  const href = timer.taskId
    ? `/admin/tarefas/${timer.taskId}`
    : `/admin/projetos/${timer.projectId}?tab=horas`;

  function stop() {
    startTransition(async () => {
      const result = await stopTimer();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Tempo registrado.");
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pr-0.5 pl-2.5 text-xs ring-1 ring-primary/30">
      <span className="size-1.5 animate-pulse rounded-full bg-primary" aria-hidden />
      <Link
        href={href}
        className="sr-only sm:not-sr-only sm:max-w-28 lg:max-w-40 sm:truncate font-medium text-foreground hover:text-primary"
        title={`${label} · ${timer.projectName}`}
      >
        {label}
      </Link>
      <span className="font-mono tabular-nums text-muted-foreground">
        {now ? formatElapsed(now - started) : "…"}
      </span>
      <Button
        size="icon-xs"
        variant="ghost"
        className="rounded-full"
        aria-label="Parar cronômetro"
        title="Parar cronômetro"
        disabled={pending}
        onClick={stop}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Square className="fill-current" />}
      </Button>
    </div>
  );
}

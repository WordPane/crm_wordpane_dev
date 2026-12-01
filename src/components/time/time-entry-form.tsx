"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addTimeEntry } from "@/server/actions/time";

const NO_TASK = "__none__";

/** Lançamento manual de horas (data, duração, descrição, faturável). */
export function TimeEntryForm({
  projectId,
  taskId,
  tasks,
  today,
}: {
  projectId: string;
  /** Fixa a tarefa (página da tarefa). */
  taskId?: string;
  /** Tarefas do projeto para escolher (aba Horas do projeto). */
  tasks?: { id: string; title: string }[];
  /** yyyy-MM-dd (fuso da aplicação). */
  today: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState(today);
  const [duration, setDuration] = useState("");
  const [note, setNote] = useState("");
  const [billable, setBillable] = useState(true);
  const [selectedTask, setSelectedTask] = useState(NO_TASK);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await addTimeEntry({
        projectId,
        taskId: taskId ?? (selectedTask === NO_TASK ? "" : selectedTask),
        date,
        duration,
        note,
        billable,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setDuration("");
      setNote("");
      toast.success("Horas registradas.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      {tasks && (
        <Select value={selectedTask} onValueChange={(v) => setSelectedTask(v ?? NO_TASK)}>
          <SelectTrigger className="w-52" aria-label="Tarefa">
            <SelectValue>
              {(value: string | null) =>
                !value || value === NO_TASK
                  ? "Sem tarefa (projeto)"
                  : (tasks.find((t) => t.id === value)?.title ?? "Tarefa")
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_TASK}>Sem tarefa (projeto)</SelectItem>
            {tasks.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Input
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="w-36"
        aria-label="Data"
        required
      />
      <Input
        value={duration}
        onChange={(e) => setDuration(e.target.value)}
        placeholder="1:30"
        className="w-20"
        aria-label="Duração (ex.: 1:30, 45min, 1,5)"
        title="Ex.: 1:30, 1h30, 45min ou 1,5"
        required
      />
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="O que foi feito (opcional)"
        maxLength={500}
        className="min-w-40 flex-1"
        aria-label="Descrição"
      />
      <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Checkbox checked={billable} onCheckedChange={(v) => setBillable(v === true)} />
        Faturável
      </label>
      <Button type="submit" size="sm" variant="outline" disabled={pending || !duration.trim()}>
        {pending ? <Loader2 className="animate-spin" /> : <Plus />}
        Lançar
      </Button>
    </form>
  );
}

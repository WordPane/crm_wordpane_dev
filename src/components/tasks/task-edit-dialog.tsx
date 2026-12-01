"use client";

import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Task } from "@/lib/db/schema";
import { priorities, priorityLabels } from "@/lib/validations/project";
import { updateTask } from "@/server/actions/tasks";

type TaskDetails = {
  title: string;
  description: string;
  dueDate: string;
  priority: Task["priority"];
};
export function TaskEditDialog({
  taskId,
  ...details
}: TaskDetails & { taskId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const form = useForm<TaskDetails>({ defaultValues: details });

  function onSubmit(values: TaskDetails) {
    setError(null);
    if (!values.title.trim()) {
      setError("Título é obrigatório.");
      return;
    }
    startTransition(async () => {
      const result = await updateTask(taskId, values);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast.success("Tarefa atualizada.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => {
        form.reset(details);
        setError(null);
        setOpen(true);
      }}>
        <Pencil />
        Editar
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar tarefa</DialogTitle>
            <DialogDescription>
              Atualize o título, a descrição, a prioridade e o prazo da tarefa.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="te-title">Título *</Label>
              <Input id="te-title" {...form.register("title")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="te-description">Descrição</Label>
              <Textarea
                id="te-description"
                rows={5}
                {...form.register("description")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="te-priority">Prioridade</Label>
              <Controller
                control={form.control}
                name="priority"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="te-priority" aria-label="Prioridade" className="w-full">
                      <SelectValue>{priorityLabels[field.value]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {priorities.map((priority) => (
                        <SelectItem key={priority} value={priority}>
                          {priorityLabels[priority]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="te-due">Prazo</Label>
              <Input id="te-due" type="date" {...form.register("dueDate")} />
              <p className="text-xs text-muted-foreground">
                Deixe em branco para remover o prazo.
              </p>
            </div>

            {error && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                Salvar alterações
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

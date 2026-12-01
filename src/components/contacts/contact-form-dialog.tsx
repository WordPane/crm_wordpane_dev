"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { maskPhone } from "@/lib/format";
import type { ContactItem } from "@/lib/queries/contacts";
import {
  contactFormSchema,
  emptyContactValues,
  type ContactFormValues,
} from "@/lib/validations/contact";
import { createContact, updateContact } from "@/server/actions/contacts";

export function ContactFormDialog({
  open,
  onOpenChange,
  contact,
  companyId,
  companies,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Presente = edição. */
  contact?: ContactItem | null;
  /** Cliente fixo (aba Contatos do cliente). */
  companyId?: string;
  /** Lista de clientes para escolher (página geral de contatos). */
  companies?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const isEdit = !!contact;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const form = useForm<ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: contact
      ? {
          companyId: contact.companyId,
          name: contact.name,
          email: contact.email ?? "",
          phone: contact.phone ?? "",
          position: contact.position ?? "",
          isPrimary: contact.isPrimary,
          notes: contact.notes ?? "",
        }
      : { ...emptyContactValues, companyId: companyId ?? "" },
  });
  const { errors } = form.formState;

  function onSubmit(values: ContactFormValues) {
    setError(null);
    startTransition(async () => {
      const result = isEdit
        ? await updateContact(contact.id, values)
        : await createContact(values);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast.success(isEdit ? "Contato atualizado." : "Contato adicionado.");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar contato" : "Novo contato"}</DialogTitle>
          <DialogDescription>
            Pessoa com quem você fala neste cliente. Não dá acesso ao portal.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          {companies && (
            <div className="space-y-1.5">
              <Label>Cliente *</Label>
              <Controller
                control={form.control}
                name="companyId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={(v) => field.onChange(v ?? "")}>
                    <SelectTrigger className="w-full" aria-label="Cliente">
                      <SelectValue>
                        {(value: string | null) =>
                          companies.find((c) => c.id === value)?.name ?? "Selecione o cliente"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {companies.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.companyId && (
                <p className="text-xs text-destructive">{errors.companyId.message}</p>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ct-name">Nome *</Label>
              <Input id="ct-name" aria-invalid={!!errors.name} {...form.register("name")} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ct-position">Cargo</Label>
              <Input
                id="ct-position"
                placeholder="Ex.: Diretor comercial"
                {...form.register("position")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ct-phone">WhatsApp / telefone</Label>
              <Controller
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <Input
                    id="ct-phone"
                    inputMode="tel"
                    placeholder="(00) 00000-0000"
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(maskPhone(e.target.value))}
                  />
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ct-email">E-mail</Label>
              <Input
                id="ct-email"
                type="email"
                aria-invalid={!!errors.email}
                {...form.register("email")}
              />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ct-notes">Observações</Label>
            <Textarea
              id="ct-notes"
              rows={2}
              placeholder="Melhor horário, preferências, aniversário…"
              {...form.register("notes")}
            />
          </div>

          <Controller
            control={form.control}
            name="isPrimary"
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={field.value} onCheckedChange={(c) => field.onChange(!!c)} />
                Contato principal do cliente
              </label>
            )}
          />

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
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {isEdit ? "Salvar alterações" : "Adicionar contato"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

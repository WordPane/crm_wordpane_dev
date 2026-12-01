"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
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
import { submitPublicLead } from "@/server/actions/leads";

const NONE = "__none__";

export function PublicLeadForm({
  token,
  services,
  tracking,
}: {
  token: string;
  services: string[];
  /** UTM e página de origem (vindos da URL do formulário). */
  tracking: Record<string, string>;
}) {
  const [values, setValues] = useState({
    name: "",
    email: "",
    phone: "",
    company: "",
    service: "",
    message: "",
    website: "",
  });
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function set<K extends keyof typeof values>(key: K, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await submitPublicLead(token, { ...tracking, ...values });
      if (!result.ok) {
        setError({ text: result.error, field: result.field });
        return;
      }
      setDone(result.message);
    });
  }

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <CheckCircle2 className="size-12 text-primary" />
        <p className="max-w-sm text-base font-medium">{done}</p>
      </div>
    );
  }

  const invalid = (field: string) => error?.field === field;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="lf-name">Nome *</Label>
          <Input
            id="lf-name"
            autoComplete="name"
            required
            aria-invalid={invalid("name")}
            value={values.name}
            onChange={(e) => set("name", e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lf-phone">WhatsApp</Label>
          <Input
            id="lf-phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="(00) 00000-0000"
            value={values.phone}
            onChange={(e) => set("phone", maskPhone(e.target.value))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lf-email">E-mail</Label>
          <Input
            id="lf-email"
            type="email"
            autoComplete="email"
            aria-invalid={invalid("email")}
            value={values.email}
            onChange={(e) => set("email", e.target.value)}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="lf-company">Empresa</Label>
          <Input
            id="lf-company"
            autoComplete="organization"
            value={values.company}
            onChange={(e) => set("company", e.target.value)}
          />
        </div>
        {services.length > 0 && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Tenho interesse em</Label>
            <Select
              value={values.service || NONE}
              onValueChange={(v) => set("service", !v || v === NONE ? "" : v)}
            >
              <SelectTrigger className="w-full" aria-label="Serviço de interesse">
                <SelectValue>
                  {(value: string | null) =>
                    !value || value === NONE ? "Selecione (opcional)" : value
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Ainda não sei</SelectItem>
                {services.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="lf-message">Como podemos ajudar?</Label>
          <Textarea
            id="lf-message"
            rows={4}
            value={values.message}
            onChange={(e) => set("message", e.target.value)}
          />
        </div>
      </div>

      {/* Isca para robôs — invisível para pessoas */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label htmlFor="lf-website">Site</label>
        <input
          id="lf-website"
          tabIndex={-1}
          autoComplete="off"
          value={values.website}
          onChange={(e) => set("website", e.target.value)}
        />
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error.text}
        </p>
      )}

      <Button type="submit" className="w-full" size="lg" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Enviar
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Usamos seus dados apenas para responder ao seu contato.
      </p>
    </form>
  );
}

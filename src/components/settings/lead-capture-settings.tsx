"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Copy, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { LeadCaptureSettings } from "@/lib/leads/settings";
import {
  leadCaptureSettingsSchema,
  type LeadCaptureSettingsValues,
} from "@/lib/validations/lead";
import {
  regenerateLeadToken,
  updateLeadCaptureSettings,
} from "@/server/actions/lead-settings";

type Option = { id: string; name: string };
const NONE = "__none__";

function copy(value: string, label: string) {
  navigator.clipboard.writeText(value).then(
    () => toast.success(`${label} copiado.`),
    () => toast.error("Não foi possível copiar."),
  );
}

function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="relative">
      <pre className="max-h-72 overflow-auto rounded-lg bg-muted p-3 pr-12 font-mono text-xs leading-relaxed text-foreground/90 ring-1 ring-foreground/10">
        {code}
      </pre>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        className="absolute top-2 right-2"
        aria-label={`Copiar ${label}`}
        onClick={() => copy(code, label)}
      >
        <Copy />
      </Button>
    </div>
  );
}

function snippets(appUrl: string, token: string) {
  const formUrl = `${appUrl}/formulario/${token}`;
  const apiUrl = `${appUrl}/api/public/leads`;
  return {
    formUrl,
    iframe: `<iframe
  src="${formUrl}?embed=1"
  style="width:100%;max-width:560px;height:720px;border:0;"
  title="Formulário de contato"
  loading="lazy"></iframe>`,
    html: `<form action="${apiUrl}" method="POST">
  <input type="hidden" name="token" value="${token}">
  <!-- Para onde voltar após enviar (página de obrigado do seu site) -->
  <input type="hidden" name="redirect" value="https://SEU-SITE/obrigado">
  <!-- Anti-robô: deixe vazio e escondido -->
  <input type="text" name="website" style="display:none" tabindex="-1" autocomplete="off">

  <input name="nome" placeholder="Nome" required>
  <input name="email" type="email" placeholder="E-mail">
  <input name="telefone" placeholder="WhatsApp">
  <input name="empresa" placeholder="Empresa">
  <input name="servico" placeholder="Serviço de interesse">
  <textarea name="mensagem" placeholder="Mensagem"></textarea>
  <button type="submit">Enviar</button>
</form>`,
    fetch: `// Envie do seu formulário (React, Astro, WordPress…) — inclui as UTMs da URL
const params = new URLSearchParams(location.search);
const res = await fetch("${apiUrl}", {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Lead-Token": "${token}" },
  body: JSON.stringify({
    nome: form.nome.value,
    email: form.email.value,
    telefone: form.telefone.value,
    empresa: form.empresa.value,
    servico: form.servico.value,
    mensagem: form.mensagem.value,
    utm_source: params.get("utm_source"),
    utm_medium: params.get("utm_medium"),
    utm_campaign: params.get("utm_campaign"),
    page: location.href,
  }),
});
const data = await res.json(); // { ok: true, message } ou { ok: false, error }`,
  };
}

export function LeadCaptureSettingsCard({
  settings,
  appUrl,
  stages,
  owners,
}: {
  settings: LeadCaptureSettings;
  appUrl: string;
  stages: Option[];
  owners: Option[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmRegen, setConfirmRegen] = useState(false);

  const form = useForm<LeadCaptureSettingsValues>({
    resolver: zodResolver(leadCaptureSettingsSchema),
    defaultValues: {
      enabled: settings.enabled,
      stageId: settings.stageId ?? "",
      ownerId: settings.ownerId ?? "",
      allowedOrigins: settings.allowedOrigins.join("\n"),
      formTitle: settings.formTitle,
      formIntro: settings.formIntro,
      successMessage: settings.successMessage,
      showServices: settings.showServices,
    },
  });
  const { errors } = form.formState;
  const code = snippets(appUrl, settings.token);

  function onSubmit(values: LeadCaptureSettingsValues) {
    setError(null);
    startTransition(async () => {
      const result = await updateLeadCaptureSettings(values);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast.success("Captura de leads salva.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Captura de leads do site</CardTitle>
        <CardDescription>
          Quem preencher o formulário do seu site entra direto no funil de
          vendas, com aviso para a equipe. Contatos repetidos são agrupados
          na mesma oportunidade.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <Controller
            control={form.control}
            name="enabled"
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox
                  checked={field.value}
                  onCheckedChange={(c) => field.onChange(!!c)}
                />
                Receber leads do site
              </label>
            )}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Funil e etapa de entrada</Label>
              <Controller
                control={form.control}
                name="stageId"
                render={({ field }) => (
                  <Select
                    value={field.value || NONE}
                    onValueChange={(v) => field.onChange(!v || v === NONE ? "" : v)}
                  >
                    <SelectTrigger className="w-full" aria-label="Etapa de entrada">
                      <SelectValue>
                        {(value: string | null) =>
                          stages.find((s) => s.id === value)?.name ??
                          "Primeira etapa do funil padrão"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Primeira etapa do funil padrão</SelectItem>
                      {stages.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Responsável pelos novos leads</Label>
              <Controller
                control={form.control}
                name="ownerId"
                render={({ field }) => (
                  <Select
                    value={field.value || NONE}
                    onValueChange={(v) => field.onChange(!v || v === NONE ? "" : v)}
                  >
                    <SelectTrigger className="w-full" aria-label="Responsável padrão">
                      <SelectValue>
                        {(value: string | null) =>
                          owners.find((o) => o.id === value)?.name ??
                          "Ninguém (avisa os super admins)"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Ninguém (avisa os super admins)</SelectItem>
                      {owners.map((o) => (
                        <SelectItem key={o.id} value={o.id}>
                          {o.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lc-origins">Sites autorizados (opcional)</Label>
            <Textarea
              id="lc-origins"
              rows={2}
              placeholder={"https://meusite.com.br\nhttps://www.meusite.com.br"}
              {...form.register("allowedOrigins")}
            />
            <p className="text-xs text-muted-foreground">
              Um por linha. Em branco, qualquer site com o token pode enviar.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lc-title">Título do formulário pronto</Label>
              <Input id="lc-title" {...form.register("formTitle")} />
              {errors.formTitle && (
                <p className="text-xs text-destructive">{errors.formTitle.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lc-success">Mensagem após o envio</Label>
              <Input id="lc-success" {...form.register("successMessage")} />
              {errors.successMessage && (
                <p className="text-xs text-destructive">
                  {errors.successMessage.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="lc-intro">Texto de apresentação</Label>
              <Input id="lc-intro" {...form.register("formIntro")} />
            </div>
          </div>

          <Controller
            control={form.control}
            name="showServices"
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <Checkbox
                  checked={field.value}
                  onCheckedChange={(c) => field.onChange(!!c)}
                />
                Mostrar os serviços do catálogo no formulário pronto
              </label>
            )}
          />

          {error && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Salvar
            </Button>
          </div>
        </form>

        {settings.enabled ? (
          <div className="space-y-4 border-t border-border pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Como ligar ao seu site</h3>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setConfirmRegen(true)}
              >
                <RefreshCw />
                Gerar novo token
              </Button>
            </div>

            <Tabs defaultValue="link">
              <TabsList>
                <TabsTrigger value="link">Formulário pronto</TabsTrigger>
                <TabsTrigger value="html">HTML</TabsTrigger>
                <TabsTrigger value="api">JavaScript / API</TabsTrigger>
              </TabsList>
              <TabsContent value="link" className="space-y-3 pt-3">
                <p className="text-sm text-muted-foreground">
                  Use o link direto (bio do Instagram, WhatsApp, anúncios) ou
                  cole o código abaixo para embutir no site.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Input readOnly value={code.formUrl} className="min-w-0 flex-1 font-mono text-xs" />
                  <Button type="button" variant="outline" onClick={() => copy(code.formUrl, "Link")}>
                    <Copy />
                    Copiar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    render={<a href={code.formUrl} target="_blank" rel="noreferrer" />}
                  >
                    <ExternalLink />
                    Abrir
                  </Button>
                </div>
                <CodeBlock code={code.iframe} label="Código do iframe" />
              </TabsContent>
              <TabsContent value="html" className="space-y-3 pt-3">
                <p className="text-sm text-muted-foreground">
                  Para um formulário HTML do seu site. Os campos aceitam nomes em
                  português ou inglês (nome/name, telefone/phone…).
                </p>
                <CodeBlock code={code.html} label="Código HTML" />
              </TabsContent>
              <TabsContent value="api" className="space-y-3 pt-3">
                <p className="text-sm text-muted-foreground">
                  Para formulários com JavaScript. Envie as UTMs para saber de
                  qual campanha veio cada lead.
                </p>
                <CodeBlock code={code.fetch} label="Código JavaScript" />
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <p className="border-t border-border pt-6 text-sm text-muted-foreground">
            Ative e salve para gerar o link do formulário e os códigos de
            integração.
          </p>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmRegen}
        onOpenChange={setConfirmRegen}
        title="Gerar novo token"
        description="O link e os códigos atuais param de funcionar imediatamente. Você precisará atualizar o seu site."
        confirmLabel="Gerar novo token"
        onConfirm={async () => {
          const result = await regenerateLeadToken();
          if ("error" in result) return result.error;
          toast.success("Novo token gerado. Atualize o código no seu site.");
          router.refresh();
          return null;
        }}
      />
    </Card>
  );
}

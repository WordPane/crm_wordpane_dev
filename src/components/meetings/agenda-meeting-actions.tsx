"use client";

import { CalendarPlus, Loader2, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { MeetingDialog } from "@/components/meetings/meeting-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GoogleConnectionInfo } from "@/lib/meetings/google-account";
import { disconnectGoogleCalendar, saveGoogleCalendarApp, startGoogleConnection } from "@/server/actions/google-calendar";

type Option = { id: string; name: string };
export function AgendaMeetingActions({ connection, admin, owners, companies, currentUserId }: {
  connection: GoogleConnectionInfo; admin: boolean; owners: Option[]; companies: Option[]; currentUserId: string;
}) {
  const [create, setCreate] = useState(false);
  const [settings, setSettings] = useState(false);
  const [secret, setSecret] = useState("");
  const [clientId, setClientId] = useState(connection.oauthClientId);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  function connect() {
    startTransition(async () => {
      const result = await startGoogleConnection();
      if ("error" in result) toast.error(result.error);
      else window.location.assign(result.url);
    });
  }
  return <>
    <Button variant="outline" onClick={() => setSettings(true)}><Video />Google Agenda</Button>
    <Button onClick={() => setCreate(true)}><CalendarPlus />Agendar reunião</Button>
    {create && <MeetingDialog open onOpenChange={setCreate} currentUserId={currentUserId} owners={owners} companies={companies} googleConnected={!!connection.email} />}
    <Dialog open={settings} onOpenChange={setSettings}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Google Agenda e Meet</DialogTitle>
          <DialogDescription>Use sua agenda Google para criar reuniões com videoconferência e convidar clientes.</DialogDescription>
        </DialogHeader>
        {connection.email && <p className="break-all text-sm">Conta conectada: <strong>{connection.email}</strong></p>}
        {connection.configured ? <div className="flex flex-wrap gap-2">
          <Button onClick={connect} disabled={pending}>{pending && <Loader2 className="animate-spin" />}{connection.email ? "Reconectar conta" : "Conectar minha conta Google"}</Button>
          {connection.email && <Button variant="outline" disabled={pending} onClick={() => startTransition(async () => {
            const result = await disconnectGoogleCalendar();
            if ("error" in result) toast.error(result.error);
            else { toast.success("Conta desconectada do CRM."); router.refresh(); }
          })}>Desconectar do CRM</Button>}
        </div> : <p className="text-sm text-muted-foreground">{admin ? "Cadastre as credenciais do aplicativo para liberar a conexão da equipe." : "Peça ao administrador para cadastrar o aplicativo do Google."}</p>}
        {admin && <details className="rounded-lg border px-3 py-2" open={!connection.configured}>
          <summary className="cursor-pointer text-sm font-medium">Configurar aplicativo Google</summary>
          <form className="mt-3 space-y-3" onSubmit={e => {
            e.preventDefault();
            startTransition(async () => {
              const result = await saveGoogleCalendarApp({ clientId, clientSecret: secret });
              if ("error" in result) toast.error(result.error);
              else { setSecret(""); toast.success("Aplicativo Google configurado."); router.refresh(); }
            });
          }}>
            <p className="text-xs text-muted-foreground">No Google Cloud, ative a Google Calendar API, configure o consentimento e crie um cliente OAuth do tipo Aplicativo da Web. Cadastre este endereço de redirecionamento autorizado.</p>
            {connection.redirectUri ? <code className="block select-all break-all text-xs">{connection.redirectUri}</code> : <p className="text-xs text-destructive">Configure AUTH_URL com a URL pública do CRM no servidor.</p>}
            <div className="space-y-1"><Label htmlFor="google-client">ID do cliente OAuth</Label><Input id="google-client" required value={clientId} onChange={e => setClientId(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="google-secret">Segredo do cliente</Label><Input id="google-secret" type="password" autoComplete="new-password" required={!connection.oauthClientId} placeholder={connection.oauthClientId ? "Deixe vazio para manter o atual" : undefined} value={secret} onChange={e => setSecret(e.target.value)} /></div>
            <Button type="submit" variant="outline" disabled={pending}>Salvar aplicativo</Button>
          </form>
        </details>}
      </DialogContent>
    </Dialog>
  </>;
}

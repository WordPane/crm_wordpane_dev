"use client";

import type { Editor } from "@tiptap/react";
import { Lock, MessageSquare, MessagesSquare, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { renderRichComment } from "@/components/comments/render-rich-comment";
import { RichCommentEditor } from "@/components/comments/rich-editor";
import { uploadCommentImage } from "@/components/comments/upload-image";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import type { DemandMessageItem } from "@/lib/queries/support";
import { cn } from "@/lib/utils";
import { formatDateTime, initials } from "@/lib/utils/format";
import { fillReplyTemplate } from "@/lib/validations/support";
import { deleteDemandMessage, postDemandMessage } from "@/server/actions/support";

type Template = { id: string; title: string; body: string };

const noTaskHref = () => "#";

/**
 * Conversa da demanda (estilo ticket). A equipe pode escrever notas internas
 * e inserir respostas prontas; o cliente vê apenas as mensagens públicas.
 */
export function DemandThread({
  demandId,
  messages,
  viewer,
  currentUserId,
  isSuperAdmin = false,
  templates = [],
  templateVars,
  closed = false,
  readOnly = false,
}: {
  demandId: string;
  messages: DemandMessageItem[];
  viewer: "team" | "client";
  currentUserId: string;
  isSuperAdmin?: boolean;
  templates?: Template[];
  templateVars?: { cliente: string; empresa: string; demanda: string };
  /** Demanda concluída/recusada: avisa que responder reabre. */
  closed?: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState<DemandMessageItem | null>(null);
  const isTeam = viewer === "team";

  async function submit(html: string) {
    setSending(true);
    try {
      const result = await postDemandMessage(demandId, { body: html, internal });
      if ("error" in result) {
        toast.error(result.error);
        return false;
      }
      toast.success(internal ? "Nota interna salva." : "Mensagem enviada.");
      setInternal(false);
      router.refresh();
      return true;
    } finally {
      setSending(false);
    }
  }

  function insertTemplate(editor: Editor, template: Template) {
    const html = templateVars ? fillReplyTemplate(template.body, templateVars) : template.body;
    editor.chain().focus().insertContent(html).run();
  }

  const templateMenu =
    isTeam && templates.length > 0
      ? (editor: Editor) => (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  title="Respostas prontas"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                />
              }
            >
              <MessagesSquare className="size-4" />
              Respostas prontas
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              {templates.map((t) => (
                <DropdownMenuItem key={t.id} onClick={() => insertTemplate(editor, t)}>
                  <span className="truncate">{t.title}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )
      : undefined;

  return (
    <div className="space-y-5">
      {messages.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <MessageSquare className="size-10 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">
            {isTeam
              ? "Nenhuma mensagem ainda. Responda ao cliente por aqui."
              : "Nenhuma mensagem ainda. Fale com a equipe por aqui."}
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {messages.map((m) => {
            const fromClient = m.author?.role === "client";
            const canDelete =
              isTeam && (isSuperAdmin || m.author?.id === currentUserId);
            return (
              <li
                key={m.id}
                className={cn(
                  "flex items-start gap-3 rounded-xl p-3",
                  m.internal
                    ? "bg-amber-400/10 ring-1 ring-amber-400/30"
                    : fromClient
                      ? "bg-foreground/[0.03] ring-1 ring-foreground/10"
                      : "",
                )}
              >
                <Avatar>
                  {m.author?.avatarUrl && (
                    <AvatarImage src={m.author.avatarUrl} alt={m.author.name} />
                  )}
                  <AvatarFallback>{m.author ? initials(m.author.name) : "?"}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">
                      {m.author?.name ?? "Usuário removido"}
                    </span>
                    {isTeam && fromClient && (
                      <span className="chip border-amber-400/30 bg-amber-400/10 text-amber-700 dark:text-amber-300">
                        Cliente
                      </span>
                    )}
                    {!isTeam && !fromClient && <span className="chip">Equipe</span>}
                    {m.internal && (
                      <span className="chip inline-flex items-center gap-1 border-amber-400/30 bg-amber-400/10 text-amber-700 dark:text-amber-300">
                        <Lock className="size-3" />
                        Nota interna
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(m.createdAt)}
                    </span>
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Excluir mensagem"
                        className="ml-auto text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleting(m)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                  {renderRichComment(m.body, [], [], noTaskHref)}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {readOnly ? <p className="text-sm text-muted-foreground">Esta demanda está encerrada. <Link href="/portal/demandas/nova" className="text-primary hover:underline">Abrir nova demanda</Link></p> : <div
        className={cn(
          "space-y-2 rounded-xl p-3 ring-1",
          internal ? "bg-amber-400/5 ring-amber-400/40" : "ring-foreground/10",
        )}
      >
        {closed && (
          <p className="text-xs text-muted-foreground">
            {isTeam
              ? "Esta demanda está encerrada. O cliente ainda pode responder, e a resposta dele a reabre."
              : "Esta demanda foi encerrada. Se responder, ela volta para análise da equipe."}
          </p>
        )}
        <RichCommentEditor
          users={[]}
          tasks={[]}
          placeholder={
            internal
              ? "Nota interna, visível só para a equipe..."
              : isTeam
                ? "Responder ao cliente..."
                : "Escreva sua mensagem para a equipe..."
          }
          submitLabel={internal ? "Salvar nota" : "Enviar"}
          onSubmit={(value) => submit(value.html)}
          uploadImage={uploadCommentImage}
          hint={null}
          extraToolbar={templateMenu}
        />
        {isTeam && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="demand-internal-note"
              disabled={sending}
              checked={internal}
              onCheckedChange={(v) => setInternal(v === true)}
            />
            <Label htmlFor="demand-internal-note" className="text-xs font-normal text-muted-foreground">
              Nota interna (o cliente não vê)
            </Label>
          </div>
        )}
      </div>}

      {deleting && (
        <ConfirmDialog
          open={deleting !== null}
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          title="Excluir mensagem"
          description="A mensagem será removida da conversa. Esta ação não pode ser desfeita."
          onConfirm={async () => {
            const result = await deleteDemandMessage(deleting.id);
            if ("error" in result) return result.error;
            toast.success("Mensagem excluída.");
            setDeleting(null);
            router.refresh();
            return null;
          }}
        />
      )}
    </div>
  );
}

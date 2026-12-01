"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { Bold, Italic, List, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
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
import type { ReplyTemplate } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import {
  createReplyTemplate,
  deleteReplyTemplate,
  updateReplyTemplate,
} from "@/server/actions/support";

const PLACEHOLDERS = ["{cliente}", "{empresa}", "{demanda}"];

function TemplateDialog({
  template,
  open,
  onOpenChange,
}: {
  template: ReplyTemplate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(template?.title ?? "");
  const [pending, startTransition] = useTransition();
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({ heading: false, codeBlock: false, code: false, blockquote: false }),
      Link.configure({ openOnClick: false }),
    ],
    content: template?.body ?? "",
    editorProps: {
      attributes: {
        class:
          "kb-article min-h-[160px] max-h-[320px] overflow-y-auto rounded-b-lg border border-t-0 border-input px-3 py-2 text-sm outline-none focus-visible:border-ring",
      },
    },
  });

  function save() {
    if (!editor) return;
    startTransition(async () => {
      const input = { title, body: editor.getHTML() };
      const result = template
        ? await updateReplyTemplate(template.id, input)
        : await createReplyTemplate(input);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(template ? "Resposta atualizada." : "Resposta criada.");
      onOpenChange(false);
      router.refresh();
    });
  }

  const toolClass = (active: boolean) =>
    cn(
      "rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
      active && "bg-accent text-foreground",
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{template ? "Editar resposta pronta" : "Nova resposta pronta"}</DialogTitle>
          <DialogDescription>
            Use {PLACEHOLDERS.join(", ")} para preencher com o nome do cliente, da
            empresa e o título da demanda.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reply-title">Nome</Label>
            <Input
              id="reply-title"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Pedido de acesso ao painel"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Texto</Label>
            {editor && (
              <div>
                <div className="flex flex-wrap items-center gap-0.5 rounded-t-lg border border-input bg-muted/40 px-1.5 py-1">
                  <button type="button" onMouseDown={(e) => e.preventDefault()} title="Negrito" className={toolClass(editor.isActive("bold"))} onClick={() => editor.chain().focus().toggleBold().run()}>
                    <Bold className="size-4" />
                  </button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} title="Itálico" className={toolClass(editor.isActive("italic"))} onClick={() => editor.chain().focus().toggleItalic().run()}>
                    <Italic className="size-4" />
                  </button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} title="Lista" className={toolClass(editor.isActive("bulletList"))} onClick={() => editor.chain().focus().toggleBulletList().run()}>
                    <List className="size-4" />
                  </button>
                  <span className="mx-1 h-4 w-px bg-border" />
                  {PLACEHOLDERS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      className="rounded-md px-1.5 py-1 font-mono text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      onClick={() => editor.chain().focus().insertContent(p).run()}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <EditorContent editor={editor} />
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={pending || !title.trim()}>
            {pending && <Loader2 className="animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Respostas prontas usadas na conversa das demandas (aba Suporte). */
export function ReplyTemplateManager({ templates }: { templates: ReplyTemplate[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<ReplyTemplate | "new" | null>(null);
  const [deleting, setDeleting] = useState<ReplyTemplate | null>(null);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>Respostas prontas</CardTitle>
          <CardDescription>
            Textos que a equipe insere com um clique ao responder uma demanda.
          </CardDescription>
        </div>
        <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
          <Plus />
          Nova resposta
        </Button>
      </CardHeader>
      <CardContent>
        {templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma resposta pronta cadastrada.</p>
        ) : (
          <ul className="divide-y divide-border">
            {templates.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {t.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}
                  </p>
                </div>
                <Button variant="ghost" size="icon-xs" aria-label={`Editar ${t.title}`} onClick={() => setEditing(t)}>
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Excluir ${t.title}`}
                  className="hover:text-destructive"
                  onClick={() => setDeleting(t)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      {editing && (
        <TemplateDialog
          key={editing === "new" ? "new" : editing.id}
          template={editing === "new" ? null : editing}
          open={editing !== null}
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          open={deleting !== null}
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          title="Excluir resposta pronta"
          description={`Excluir "${deleting.title}"? Mensagens já enviadas não mudam.`}
          onConfirm={async () => {
            const result = await deleteReplyTemplate(deleting.id);
            if ("error" in result) return result.error;
            toast.success("Resposta excluída.");
            setDeleting(null);
            router.refresh();
            return null;
          }}
        />
      )}
    </Card>
  );
}

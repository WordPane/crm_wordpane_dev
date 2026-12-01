"use client";

import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Quote,
  Save,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { uploadCommentImage } from "@/components/comments/upload-image";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { saveKbArticle } from "@/server/actions/support";

function Tool({
  title,
  active,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        active && "bg-accent text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function setLink(editor: Editor) {
  const previous = editor.getAttributes("link").href as string | undefined;
  const url = window.prompt("URL do link", previous ?? "https://");
  if (url === null) return;
  if (url === "") {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    return;
  }
  editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
}

function insertImage(editor: Editor) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/png,image/jpeg,image/gif,image/webp";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const src = await uploadCommentImage(file);
      editor.chain().focus().setImage({ src }).run();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao enviar a imagem.");
    }
  };
  input.click();
}

export type KbArticleFormValues = {
  title: string;
  category: string;
  summary: string;
  body: string;
  published: boolean;
};

/** Criação/edição de artigo da base de conhecimento. */
export function KbArticleForm({
  articleId,
  initial,
  categories,
}: {
  articleId: string | null;
  initial: KbArticleFormValues;
  categories: string[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial.title);
  const [category, setCategory] = useState(initial.category);
  const [summary, setSummary] = useState(initial.summary);
  const [published, setPublished] = useState(initial.published);
  const [pending, startTransition] = useTransition();

  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({ link: false, heading: { levels: [2, 3] } }),
      Link.configure({ openOnClick: false }),
      Image,
      Placeholder.configure({ placeholder: "Escreva o passo a passo..." }),
    ],
    content: initial.body,
    editorProps: {
      attributes: {
        class:
          "kb-article min-h-[320px] rounded-b-lg border border-t-0 border-input bg-transparent px-4 py-3 outline-none focus-visible:border-ring",
      },
    },
  });

  function save() {
    if (!editor) return;
    startTransition(async () => {
      const result = await saveKbArticle(articleId, {
        title,
        category,
        summary,
        body: editor.getHTML(),
        published,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(articleId ? "Artigo atualizado." : "Artigo criado.");
      if (!articleId && result.id) {
        router.push(`/admin/conhecimento/${result.id}`);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="kb-title">Título</Label>
          <Input
            id="kb-title"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Como emitir a 2ª via do boleto"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kb-category">Categoria</Label>
          <Input
            id="kb-category"
            value={category}
            maxLength={80}
            list="kb-categories"
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Geral"
          />
          <datalist id="kb-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="kb-summary">Resumo</Label>
        <Textarea
          id="kb-summary"
          value={summary}
          maxLength={300}
          rows={2}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Uma frase que aparece na lista e na busca."
        />
      </div>

      <div className="space-y-1.5">
        <Label>Conteúdo</Label>
        {editor && (
          <div>
            <div className="flex flex-wrap items-center gap-0.5 rounded-t-lg border border-input bg-muted/40 px-1.5 py-1">
              <Tool title="Título de seção" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
                <Heading2 className="size-4" />
              </Tool>
              <Tool title="Subtítulo" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
                <Heading3 className="size-4" />
              </Tool>
              <span className="mx-1 h-4 w-px bg-border" />
              <Tool title="Negrito" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
                <Bold className="size-4" />
              </Tool>
              <Tool title="Itálico" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
                <Italic className="size-4" />
              </Tool>
              <Tool title="Código" active={editor.isActive("code")} onClick={() => editor.chain().focus().toggleCode().run()}>
                <Code className="size-4" />
              </Tool>
              <Tool title="Link" active={editor.isActive("link")} onClick={() => setLink(editor)}>
                <LinkIcon className="size-4" />
              </Tool>
              <span className="mx-1 h-4 w-px bg-border" />
              <Tool title="Lista" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}>
                <List className="size-4" />
              </Tool>
              <Tool title="Lista numerada" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
                <ListOrdered className="size-4" />
              </Tool>
              <Tool title="Citação" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
                <Quote className="size-4" />
              </Tool>
              <Tool title="Linha divisória" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
                <Minus className="size-4" />
              </Tool>
              <Tool title="Imagem" onClick={() => insertImage(editor)}>
                <ImageIcon className="size-4" />
              </Tool>
            </div>
            <EditorContent editor={editor} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Checkbox
            id="kb-published"
            checked={published}
            onCheckedChange={(v) => setPublished(v === true)}
          />
          <Label htmlFor="kb-published" className="font-normal">
            Publicado no portal do cliente
          </Label>
        </div>
        <Button onClick={save} disabled={pending || !editor}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar artigo
        </Button>
      </div>
    </div>
  );
}

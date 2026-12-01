import type { Metadata } from "next";
import { BookOpen, Eye, Plus, Search, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireTeam, requireUser } from "@/lib/access/permissions";
import { listKbArticles, listKbCategories } from "@/lib/queries/support";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Base de conhecimento" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function KnowledgeBasePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; categoria?: string | string[] }>;
}) {
  const user = await requireUser();
  requireTeam(user);
  const params = await searchParams;
  const q = first(params.q);
  const category = first(params.categoria);

  const [articles, categories] = await Promise.all([
    listKbArticles({ publishedOnly: false, search: q, category: category || undefined }),
    listKbCategories(false),
  ]);

  const hrefFor = (cat: string) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (cat) sp.set("categoria", cat);
    const s = sp.toString();
    return `/admin/conhecimento${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Base de conhecimento</h1>
          <p className="text-sm text-muted-foreground">
            Artigos publicados aparecem na central de ajuda do portal do cliente.
          </p>
        </div>
        <Button render={<Link href="/admin/conhecimento/novo" />}>
          <Plus />
          Novo artigo
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form className="relative w-full max-w-xs" action="/admin/conhecimento">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Buscar artigos..." className="pl-8" />
          {category && <input type="hidden" name="categoria" value={category} />}
        </form>
        {categories.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {["", ...categories].map((cat) => (
              <Link
                key={cat || "all"}
                href={hrefFor(cat)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium ring-1 ring-foreground/10 transition-colors hover:bg-muted",
                  category === cat && "bg-primary text-primary-foreground ring-primary hover:bg-primary",
                )}
              >
                {cat || "Todas"}
              </Link>
            ))}
          </div>
        )}
      </div>

      {articles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <BookOpen className="size-12 text-muted-foreground/40" />
            <p className="font-medium">
              {q || category ? "Nenhum artigo encontrado" : "Nenhum artigo ainda"}
            </p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {q || category
                ? "Tente outra busca ou categoria."
                : "Escreva respostas para as dúvidas que os clientes mais mandam. Elas ficam disponíveis no portal."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {articles.map((a) => (
            <li key={a.id} className="relative flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admin/conhecimento/${a.id}`}
                    className="font-medium after:absolute after:inset-0 hover:text-primary"
                  >
                    {a.title}
                  </Link>
                  {!a.published && (
                    <span className="chip border-foreground/15! bg-muted! text-muted-foreground!">
                      Rascunho
                    </span>
                  )}
                </div>
                {a.summary && (
                  <p className="truncate text-sm text-muted-foreground">{a.summary}</p>
                )}
              </div>
              <span className="text-xs text-muted-foreground">{a.category}</span>
              <span className="inline-flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                <span className="inline-flex items-center gap-1" title="Visualizações">
                  <Eye className="size-3.5" />
                  {a.views}
                </span>
                <span className="inline-flex items-center gap-1" title="Ajudou">
                  <ThumbsUp className="size-3.5" />
                  {a.helpfulYes}
                </span>
                <span className="inline-flex items-center gap-1" title="Não ajudou">
                  <ThumbsDown className="size-3.5" />
                  {a.helpfulNo}
                </span>
              </span>
              <span className="w-24 text-right text-xs text-muted-foreground">
                {timeAgo(a.updatedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import { BookOpen, ChevronRight, Inbox, Search } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/lib/access/permissions";
import { listKbArticles, type KbArticleListItem } from "@/lib/queries/support";

export const metadata: Metadata = { title: "Central de ajuda" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function ArticleRow({ article }: { article: KbArticleListItem }) {
  return (
    <li>
      <Link
        href={`/portal/ajuda/${article.slug}`}
        className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
      >
        <div className="min-w-0 flex-1">
          <p className="font-medium group-hover:text-primary">{article.title}</p>
          {article.summary && (
            <p className="truncate text-sm text-muted-foreground">{article.summary}</p>
          )}
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

export default async function PortalHelpPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  await requireUser();
  const q = first((await searchParams).q);
  const articles = await listKbArticles({ publishedOnly: true, search: q });

  const byCategory = new Map<string, KbArticleListItem[]>();
  for (const a of articles) {
    const list = byCategory.get(a.category) ?? [];
    list.push(a);
    byCategory.set(a.category, list);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-extrabold">Central de ajuda</h1>
          <p className="text-sm text-muted-foreground">
            Respostas para as dúvidas mais comuns.
          </p>
        </div>
        <form className="relative" action="/portal/ajuda">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Busque por uma palavra, ex.: boleto, senha, e-mail"
            className="h-10 pl-9"
            aria-label="Buscar na central de ajuda"
          />
        </form>
      </div>

      {articles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <BookOpen className="size-12 text-muted-foreground/40" />
            <p className="font-medium">
              {q ? `Nada encontrado para "${q}"` : "Ainda não há artigos por aqui"}
            </p>
            <p className="text-sm text-muted-foreground">
              Envie sua dúvida para a equipe que respondemos por lá.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {[...byCategory.entries()].map(([category, list]) => (
            <section key={category} className="space-y-2">
              <h2 className="text-sm font-semibold text-muted-foreground">{category}</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
                {list.map((a) => (
                  <ArticleRow key={a.id} article={a} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div>
          <p className="font-medium">Não encontrou o que precisava?</p>
          <p className="text-sm text-muted-foreground">Fale direto com a equipe.</p>
        </div>
        <Button render={<Link href="/portal/demandas/nova" />}>
          <Inbox />
          Abrir demanda
        </Button>
      </div>
    </div>
  );
}

import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { KbArticleForm } from "@/components/kb/kb-article-form";
import { KbDeleteButton } from "@/components/kb/kb-delete-button";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/access/permissions";
import { getKbArticleById, listKbCategories } from "@/lib/queries/support";
import { sanitizeArticleHtml } from "@/lib/rich-text";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Editar artigo" };

export default async function EditKbArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "conhecimento");
  const { id } = await params;
  const [article, categories] = await Promise.all([
    getKbArticleById(id),
    listKbCategories(false),
  ]);
  if (!article) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-3">
        <Link
          href="/admin/conhecimento"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para a base de conhecimento
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="page-title">{article.title}</h1>
            <p className="text-sm text-muted-foreground">
              {article.views} visualizações · {article.helpfulYes} acharam útil ·{" "}
              {article.helpfulNo} não · atualizado em {formatDateTime(article.updatedAt)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {user.role === "super_admin" && (
              <KbDeleteButton id={article.id} title={article.title} />
            )}
          </div>
        </div>
      </div>
      <details className="rounded-xl border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">Prévia do artigo salvo no portal</summary>
        <article className="mx-auto mt-5 max-w-3xl space-y-4">
          <p className="text-xs font-medium text-primary">{article.category}</p>
          <h2 className="text-2xl font-extrabold">{article.title}</h2>
          <div className="kb-article" dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(article.body) }} />
        </article>
      </details>
      <Card>
        <CardContent>
          <KbArticleForm
            key={article.updatedAt.toISOString()}
            articleId={article.id}
            categories={categories}
            initial={{
              title: article.title,
              category: article.category,
              summary: article.summary ?? "",
              body: article.body,
              published: article.published,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

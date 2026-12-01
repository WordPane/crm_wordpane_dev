import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { KbFeedback } from "@/components/kb/kb-feedback";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/access/permissions";
import { sanitizeArticleHtml } from "@/lib/rich-text";
import { getPublishedKbArticle, getKbVote } from "@/lib/queries/support";
import { formatDate } from "@/lib/utils/format";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const article = await getPublishedKbArticle((await params).slug);
  return { title: article?.title ?? "Central de ajuda" };
}

export default async function PortalHelpArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const user = await requireUser();
  const { slug } = await params;
  const article = await getPublishedKbArticle(slug);
  if (!article) notFound();
  const initialVote = await getKbVote(article.id, user.id);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-3">
        <Link
          href="/portal/ajuda"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Central de ajuda
        </Link>
        <div>
          <p className="text-xs font-medium text-primary">{article.category}</p>
          <h1 className="text-2xl font-extrabold">{article.title}</h1>
          <p className="text-xs text-muted-foreground">
            Atualizado em {formatDate(article.updatedAt)}
          </p>
        </div>
      </div>

      <Card>
        <CardContent>
          <div
            className="kb-article"
            dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(article.body) }}
          />
        </CardContent>
      </Card>

      <div className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <KbFeedback key={article.id} articleId={article.id} initialVote={initialVote} />
        <p className="text-xs text-muted-foreground">
          Ainda com dúvida?{" "}
          <Link href="/portal/demandas/nova" className="font-medium text-primary hover:underline">
            Abra uma demanda
          </Link>{" "}
          e a equipe responde.
        </p>
      </div>
    </div>
  );
}

import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { KbArticleForm } from "@/components/kb/kb-article-form";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/access/permissions";
import { listKbCategories } from "@/lib/queries/support";

export const metadata: Metadata = { title: "Novo artigo" };

export default async function NewKbArticlePage() {
  const user = await requireUser();
  assertModulePage(user, "conhecimento");
  const categories = await listKbCategories(false);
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
        <h1 className="page-title">Novo artigo</h1>
      </div>
      <Card>
        <CardContent>
          <KbArticleForm
            articleId={null}
            categories={categories}
            initial={{ title: "", category: "Geral", summary: "", body: "", published: false }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

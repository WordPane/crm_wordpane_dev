import type { Metadata } from "next";
import { Building2, Plus } from "lucide-react";
import Link from "next/link";

import { CompaniesList } from "@/components/companies/companies-list";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { assertModulePage } from "@/lib/access/module-guard";
import { requireUser } from "@/lib/access/permissions";
import { listCompanies } from "@/lib/queries/companies";
import { tagsByCompany } from "@/lib/queries/tags";
import { companyStatuses } from "@/lib/validations/company";

export const metadata: Metadata = { title: "Clientes" };

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; status?: string | string[] }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "clientes");

  const { q, status: rawStatus } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const statusParam = Array.isArray(rawStatus) ? rawStatus[0] : rawStatus;
  const status = companyStatuses.find(value => value === statusParam) ?? "";
  const items = (await listCompanies(user, search)).filter(company => !status || company.status === status);
  const tagMap = await tagsByCompany(items.map(company => company.id));

  return (
    <div className="min-w-0 space-y-6 wrap-anywhere">
      <PageHeader
        title="Clientes"
        description={
          <>
            {items.length} {items.length === 1 ? "empresa encontrada" : "empresas encontradas"}
            {search && <> para &ldquo;{search}&rdquo;</>}
          </>
        }
        actions={<Button render={<Link href="/admin/clientes/novo" />}><Plus />Novo cliente</Button>}
      />
      <CompaniesList
        rows={items.map(company => ({ ...company, tags: tagMap.get(company.id) ?? [] }))}
        search={search}
        status={status}
        userId={user.id}
        canDelete={user.role === "super_admin"}
        emptyState={
          <Card>
            <EmptyState icon={Building2}>
              {search || status ? (
                <>
                  <p className="font-medium">Nenhuma empresa encontrada</p>
                  <p className="text-sm text-muted-foreground">Ajuste o filtro ou o termo de busca.</p>
                </>
              ) : (
                <>
                  <p className="font-medium">Nenhum cliente cadastrado ainda</p>
                  <Button render={<Link href="/admin/clientes/novo" />} className="mt-2"><Plus />Novo cliente</Button>
                </>
              )}
            </EmptyState>
          </Card>
        }
      />
    </div>
  );
}

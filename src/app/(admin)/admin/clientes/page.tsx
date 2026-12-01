import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { Building2, Plus } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { CompanyStatusChip } from "@/components/chips";
import { CompanyRowActions } from "@/components/companies/company-row-actions";
import { CompanySearch } from "@/components/companies/company-search";
import { TagChips } from "@/components/tags/tag-chips";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireUser } from "@/lib/access/permissions";
import { listCompanies } from "@/lib/queries/companies";
import { tagsByCompany } from "@/lib/queries/tags";

export const metadata: Metadata = { title: "Clientes" };

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "clientes");

  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const items = await listCompanies(user, search);
  const tagMap = await tagsByCompany(items.map((c) => c.id));

  return (
    <div className="min-w-0 space-y-6 wrap-anywhere">
      <PageHeader
        title="Clientes"
        description={
          <>
            {items.length}{" "}
            {items.length === 1
              ? "empresa encontrada"
              : "empresas encontradas"}
            {search && <> para &ldquo;{search}&rdquo;</>}
          </>
        }
        actions={
          <Button render={<Link href="/admin/clientes/novo" />}>
            <Plus />
            Novo cliente
          </Button>
        }
      />

      <CompanySearch defaultValue={search} />

      {items.length === 0 ? (
        <Card>
          <EmptyState icon={Building2}>
            {search ? (
              <>
                <p className="font-medium">Nenhuma empresa encontrada</p>
                <p className="text-sm text-muted-foreground">
                  Tente outro termo de busca (nome, CNPJ ou CPF).
                </p>
              </>
            ) : (
              <>
                <p className="font-medium">Nenhum cliente cadastrado ainda</p>
                <p className="text-sm text-muted-foreground">
                  Cadastre o primeiro cliente para começar a operação.
                </p>
                <Button
                  render={<Link href="/admin/clientes/novo" />}
                  className="mt-2"
                >
                  <Plus />
                  Novo cliente
                </Button>
              </>
            )}
          </EmptyState>
        </Card>
      ) : (
        <div className="rounded-xl bg-card ring-1 ring-foreground/10">
          <Table responsive className="table-fixed">
            <colgroup>
              <col />
              <col className="w-40" />
              <col className="w-[13%]" />
              <col className="w-[23%]" />
              <col className="w-36" />
              <col className="w-24" />
              <col className="w-14" />
            </colgroup>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Empresa</TableHead>
                <TableHead>CNPJ/CPF</TableHead>
                <TableHead>Cidade/UF</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead>WhatsApp</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12 pr-4"><span className="sr-only">Ações</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="pl-4">
                    <Link
                      href={`/admin/clientes/${c.id}`}
                      className="block font-medium text-foreground transition-colors hover:text-primary"
                    >
                      {c.nomeFantasia || c.razaoSocial}
                      {c.nomeFantasia && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {c.razaoSocial}
                        </span>
                      )}
                    </Link>
                    <TagChips tags={tagMap.get(c.id) ?? []} className="mt-1" />
                  </TableCell>
                  <TableCell label="CNPJ/CPF" className="text-muted-foreground">
                    {c.cnpj ?? "—"}
                  </TableCell>
                  <TableCell label="Cidade/UF" className="text-muted-foreground">
                    {[c.cidade, c.estado].filter(Boolean).join("/") || "—"}
                  </TableCell>
                  <TableCell label="E-mail" className="text-muted-foreground">
                    {c.email ?? "—"}
                  </TableCell>
                  <TableCell label="WhatsApp" className="text-muted-foreground">
                    {c.whatsapp ?? "—"}
                  </TableCell>
                  <TableCell label="Status">
                    <CompanyStatusChip status={c.status} />
                  </TableCell>
                  <TableCell data-row-menu="" label="Ações" className="pr-4">
                    <CompanyRowActions
                      companyId={c.id}
                      companyName={c.nomeFantasia || c.razaoSocial}
                      canDelete={user.role === "super_admin"}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

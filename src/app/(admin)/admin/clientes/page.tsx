import type { Metadata } from "next";
import { Building2, Plus } from "lucide-react";
import Link from "next/link";

import { CompanyStatusChip } from "@/components/chips";
import { CompanyRowActions } from "@/components/companies/company-row-actions";
import { CompanySearch } from "@/components/companies/company-search";
import { TagChips } from "@/components/tags/tag-chips";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireTeam, requireUser } from "@/lib/access/permissions";
import { listCompanies } from "@/lib/queries/companies";
import { tagsByCompany } from "@/lib/queries/tags";

export const metadata: Metadata = { title: "Clientes" };

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const user = await requireUser();
  requireTeam(user);

  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const items = await listCompanies(user, search);
  const tagMap = await tagsByCompany(items.map((c) => c.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Clientes</h1>
          <p className="text-sm text-muted-foreground">
            {items.length}{" "}
            {items.length === 1
              ? "empresa encontrada"
              : "empresas encontradas"}
            {search && <> para &ldquo;{search}&rdquo;</>}
          </p>
        </div>
        <Button render={<Link href="/admin/clientes/novo" />}>
          <Plus />
          Novo cliente
        </Button>
      </div>

      <CompanySearch defaultValue={search} />

      {items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Building2 className="size-12 text-muted-foreground/40" />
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
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <div className="overflow-x-auto">
            <Table className="min-w-[52rem]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="whitespace-nowrap pl-4">Empresa</TableHead>
                  <TableHead className="whitespace-nowrap">CNPJ/CPF</TableHead>
                  <TableHead className="whitespace-nowrap">Cidade/UF</TableHead>
                  <TableHead className="whitespace-nowrap">E-mail</TableHead>
                  <TableHead className="whitespace-nowrap">WhatsApp</TableHead>
                  <TableHead className="whitespace-nowrap">Status</TableHead>
                  <TableHead className="w-12 whitespace-nowrap pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="whitespace-nowrap pl-4">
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
                      <TagChips tags={tagMap.get(c.id) ?? []} max={3} className="mt-1" />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {c.cnpj ?? "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {[c.cidade, c.estado].filter(Boolean).join("/") || "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {c.email ?? "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {c.whatsapp ?? "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <CompanyStatusChip status={c.status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap pr-4">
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
        </div>
      )}
    </div>
  );
}

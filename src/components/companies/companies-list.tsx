"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { CompanyStatusChip } from "@/components/chips";
import { CompanyRowActions } from "@/components/companies/company-row-actions";
import { CompanySearch } from "@/components/companies/company-search";
import styles from "@/components/records/list-columns.module.css";
import { ListRowDetails } from "@/components/records/list-row-details";
import { ColumnMenu, ListTools } from "@/components/records/list-tools";
import { TagChips } from "@/components/tags/tag-chips";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CompanyListItem } from "@/lib/queries/companies";
import type { TagItem } from "@/lib/queries/tags";
import { useViewPreference } from "@/lib/use-view-preference";
import { cn } from "@/lib/utils";

const columns = [
  { id: "documento", label: "CNPJ/CPF" },
  { id: "local", label: "Cidade/UF" },
  { id: "email", label: "E-mail" },
  { id: "telefone", label: "WhatsApp" },
  { id: "status", label: "Status" },
] as const;

type ColumnId = (typeof columns)[number]["id"];
const initialSelection = columns.map(({ id }) => id).join(",");
const isPrimary = (id: ColumnId) => id === "status" || id === "local";
export const companyStatusOptions = [
  { value: "ativo", label: "Ativo" },
  { value: "inativo", label: "Inativo" },
  { value: "prospect", label: "Prospect" },
] as const;

function cellValue(id: ColumnId, company: CompanyListItem) {
  switch (id) {
    case "documento": return company.cnpj || "—";
    case "local": return [company.cidade, company.estado].filter(Boolean).join("/") || "—";
    case "email": return company.email || "—";
    case "telefone": return company.whatsapp || "—";
    case "status": return <CompanyStatusChip status={company.status} />;
  }
}

export function CompaniesList({ rows, search, status, userId, canDelete, emptyState }: {
  rows: (CompanyListItem & { tags: TagItem[] })[];
  search: string;
  status: string;
  userId: string;
  canDelete: boolean;
  emptyState: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [preference, setPreference] = useViewPreference(`clientes:colunas:${userId}`, initialSelection);
  const shown = columns.filter(({ id }) => preference.split(",").includes(id));
  const secondary = shown.filter(({ id }) => !isPrimary(id));

  function setStatus(value: string) {
    const query = new URLSearchParams(window.location.search);
    if (value) query.set("status", value);
    else query.delete("status");
    router.replace(query.size ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <div className="space-y-4">
      <ListTools
        filters={<div className="flex flex-wrap items-center gap-3">
          <CompanySearch defaultValue={search} />
          <select aria-label="Filtrar por status" value={status} onChange={(event) => setStatus(event.target.value)}
            className="h-8 max-w-full rounded-lg border border-input bg-card px-2.5 text-sm text-foreground">
            <option value="">Todos os status</option>
            {companyStatusOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>}
        columns={<ColumnMenu
          available={columns}
          selected={shown.map(({ id }) => id)}
          title="Colunas de clientes"
          required="Empresa"
          isDefault={preference === initialSelection}
          onReset={() => setPreference(initialSelection)}
          onToggle={(id, checked) => {
            const next = columns.filter(column => column.id === id ? checked : shown.includes(column));
            setPreference(next.map(column => column.id).join(",") || "nenhuma");
          }}
        />}
      />
      {rows.length ? (
        <div className="rounded-xl bg-card ring-1 ring-foreground/10">
          <Table responsive className={cn(styles.table, styles.compact)}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Empresa</TableHead>
                {shown.map(({ id, label }) => <TableHead key={id}>{label}</TableHead>)}
                <TableHead className="w-12"><span className="sr-only">Ações</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(company => {
                const name = company.nomeFantasia || company.razaoSocial;
                return (
                  <TableRow key={company.id}>
                    <TableCell className="pl-4">
                      <Link href={`/admin/clientes/${company.id}`} className="block font-medium text-foreground hover:text-primary">
                        {name}
                        {company.nomeFantasia && company.nomeFantasia !== company.razaoSocial && (
                          <span className="block text-xs font-normal text-muted-foreground">{company.razaoSocial}</span>
                        )}
                      </Link>
                      <TagChips tags={company.tags} className="mt-1" />
                    </TableCell>
                    {shown.map(({ id, label }) => <TableCell key={id} label={label}
                      data-secondary-field={!isPrimary(id) ? "" : undefined} className="text-muted-foreground">
                      {cellValue(id, company)}
                    </TableCell>)}
                    <TableCell data-row-menu="" label="Ações">
                      <CompanyRowActions companyId={company.id} companyName={name} canDelete={canDelete} />
                    </TableCell>
                    <ListRowDetails details={secondary.map(({ id, label }) => ({ label, value: cellValue(id, company) }))} />
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : emptyState}
    </div>
  );
}

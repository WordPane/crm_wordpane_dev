import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { CompanySearch } from "@/components/companies/company-search";
import { ContactsTable } from "@/components/contacts/contacts-table";
import { requireUser } from "@/lib/access/permissions";
import { listContacts } from "@/lib/queries/contacts";
import { listDealCompanyOptions } from "@/lib/queries/deals";

export const metadata: Metadata = { title: "Contatos" };

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "contatos");

  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const [items, companies] = await Promise.all([
    listContacts(user, search),
    listDealCompanyOptions(user),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contatos"
        description={
          <>
            {items.length} {items.length === 1 ? "pessoa" : "pessoas"} nos seus clientes
            {search && <> para &ldquo;{search}&rdquo;</>}
          </>
        }
      />

      <CompanySearch
        defaultValue={search}
        placeholder="Buscar por nome, e-mail, telefone ou cliente..."
        label="Buscar contatos"
      />

      <ContactsTable
        contacts={items}
        companies={companies}
        showCompany
        canOpenCompany={hasTeamModule(user, "clientes")}
        emptyText={
          search
            ? "Nenhum contato encontrado para essa busca."
            : companies.length === 0
              ? "Cadastre um cliente para adicionar os contatos dele."
              : "Nenhum contato cadastrado. Os contatos das oportunidades ligadas a clientes entram aqui automaticamente."
        }
      />
    </div>
  );
}

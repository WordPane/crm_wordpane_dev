import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { FolderKanban, Plus } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ProjectFilters } from "@/components/projects/project-filters";
import { ProjectsList } from "@/components/projects/projects-list";
import { ExportCsvButton } from "@/components/reports/export-csv-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/access/permissions";
import { listCompanies } from "@/lib/queries/companies";
import { listActiveProjectStatuses, listProjects } from "@/lib/queries/projects";
import { listCurrentUserSavedViews } from "@/lib/queries/saved-views";
import { exportProjectsCsv } from "@/server/actions/reports";

export const metadata: Metadata = { title: "Projetos" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    status?: string | string[];
    empresa?: string | string[];
    concluidas?: string | string[];
  }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "projetos");

  const params = await searchParams;
  const search = first(params.q);
  const statusId = first(params.status);
  const companyId = first(params.empresa);
  const showDone = first(params.concluidas) === "sim";

  const [items, statuses, companies, savedViews] = await Promise.all([
    listProjects(user, { search, statusId, companyId, hideCompleted: !showDone }),
    listActiveProjectStatuses(user),
    listCompanies(user),
    listCurrentUserSavedViews("projetos"),
  ]);

  const companyOptions = companies.map((c) => ({
    id: c.id,
    name: c.nomeFantasia || c.razaoSocial,
  }));

  const clientLinks = new Set(hasTeamModule(user, "clientes") ? companies.map(c => c.id) : []);
  const projectRows = items.map(project => ({
    ...project,
    companyId: clientLinks.has(project.companyId) ? project.companyId : undefined,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projetos"
        description={
          <>
            {items.length}{" "}
            {items.length === 1
              ? "projeto encontrado"
              : "projetos encontrados"}
            {search && <> para &ldquo;{search}&rdquo;</>}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportCsvButton
              filename="projetos.csv"
              action={exportProjectsCsv}
              label="Exportar CSV"
            />
            <Button render={<Link href="/admin/projetos/novo" />}>
              <Plus />
              Novo projeto
            </Button>
          </div>
        }
      />

      <ProjectsList
        items={projectRows}
        userId={user.id}
        savedViews={savedViews}
        filters={
          <ProjectFilters
            search={search}
            statusId={statusId}
            companyId={companyId}
            showDone={showDone}
            statuses={statuses}
            companies={companyOptions}
          />
        }
        emptyState={
          <Card>
            <EmptyState icon={FolderKanban}>
              {search || statusId || companyId ? (
                <>
                  <p className="font-medium">Nenhum projeto encontrado</p>
                  <p className="text-sm text-muted-foreground">
                    Ajuste os filtros ou a busca para ver mais resultados.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-medium">Nenhum projeto cadastrado ainda</p>
                  <p className="text-sm text-muted-foreground">
                    Crie o primeiro projeto para começar a execução.
                  </p>
                  <Button
                    render={<Link href="/admin/projetos/novo" />}
                    className="mt-2"
                  >
                    <Plus />
                    Novo projeto
                  </Button>
                </>
              )}
            </EmptyState>
          </Card>
        }
      />
    </div>
  );
}

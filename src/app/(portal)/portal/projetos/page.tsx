import type { Metadata } from "next";
import { FolderKanban } from "lucide-react";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ProjectFilters } from "@/components/projects/project-filters";
import { ProjectsList } from "@/components/projects/projects-list";
import { Card } from "@/components/ui/card";
import { ForbiddenError, requireUser } from "@/lib/access/permissions";
import {
  listPortalProjects,
  listPortalProjectStatuses,
} from "@/lib/queries/portal";

export const metadata: Metadata = { title: "Projetos" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function PortalProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    status?: string | string[];
    concluidas?: string | string[];
  }>;
}) {
  const user = await requireUser();

  const params = await searchParams;
  const search = first(params.q);
  const statusId = first(params.status);
  const showDone = first(params.concluidas) === "sim";

  let projects, statuses;
  try {
    [projects, statuses] = await Promise.all([
      listPortalProjects(user, { search, statusId, hideCompleted: !showDone }),
      listPortalProjectStatuses(user),
    ]);
  } catch (error) {
    if (error instanceof ForbiddenError) notFound();
    throw error;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projetos"
        description={
          <>
            {projects.length}{" "}
            {projects.length === 1
              ? "projeto encontrado"
              : "projetos encontrados"}
            {search && <> para &ldquo;{search}&rdquo;</>}
          </>
        }
      />

      <ProjectsList
        items={projects}
        userId={user.id}
        portal
        filters={
          <ProjectFilters
            search={search}
            statusId={statusId}
            showDone={showDone}
            statuses={statuses}
          />
        }
        emptyState={
          <Card>
            <EmptyState icon={FolderKanban}>
              {search || statusId ? (
                <>
                  <p className="font-medium">Nenhum projeto encontrado</p>
                  <p className="text-sm text-muted-foreground">
                    Ajuste os filtros ou a busca para ver mais resultados.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-medium">Nenhum projeto por aqui ainda</p>
                  <p className="text-sm text-muted-foreground">
                    Quando a equipe iniciar um projeto para você, ele aparece
                    aqui.
                  </p>
                </>
              )}
            </EmptyState>
          </Card>
        }
      />
    </div>
  );
}

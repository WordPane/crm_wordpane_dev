import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { Inbox } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { DemandFilters } from "@/components/demands/demand-filters";
import { DemandList } from "@/components/demands/demand-list";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/access/permissions";
import type { Demand } from "@/lib/db/schema";
import {
  countOpenDemands,
  listDemands,
  listScopedMilestones,
} from "@/lib/queries/demands";
import { listProjects } from "@/lib/queries/projects";
import { listTeamSelectOptions } from "@/lib/queries/team";
import { demandQueueOptions, demandStatuses } from "@/lib/validations/demand";

export const metadata: Metadata = { title: "Demandas" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function DemandsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[]; minhas?: string; fila?: string | string[] }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "demandas");

  const params = await searchParams;
  const queue = demandQueueOptions.find((option) => option.value === first(params.fila))?.value;
  const mine = params.minhas === "1";
  const statusParam = first(params.status);
  const status = (demandStatuses as readonly string[]).includes(statusParam)
    ? (statusParam as Demand["status"])
    : "";

  const canTasks = hasTeamModule(user, "tarefas");
  const [items, openCount, projects, milestones, teamUsers] =
    await Promise.all([
      listDemands(user, { status: status || undefined, mine, queue }),
      countOpenDemands(user),
      canTasks || user.role === "super_admin" ? listProjects(user) : [],
      canTasks ? listScopedMilestones(user) : [],
      listTeamSelectOptions(user),
    ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Demandas"
        description={
          <>
            {items.length}{" "}
            {items.length === 1 ? "demanda encontrada" : "demandas encontradas"}
          </>
        }
        badge={openCount > 0 && (
          <span className="chip">
            {openCount} {openCount === 1 ? "aberta" : "abertas"}
          </span>
        )}
      />

      <DemandFilters status={status} mine={mine} queue={queue} />

      {items.length === 0 ? (
        <Card>
          <EmptyState icon={Inbox}>
            <p className="font-medium">Nenhuma demanda encontrada</p>
            <p className="text-sm text-muted-foreground">
              {status || mine || queue
                ? "Ajuste o filtro para ver mais resultados."
                : "As demandas enviadas pelos clientes aparecem aqui."}
            </p>
          </EmptyState>
        </Card>
      ) : (
        <DemandList
          canOpenCompany={hasTeamModule(user, "clientes")}
          canOpenProjects={hasTeamModule(user, "projetos")}
          canTasks={canTasks}
          demands={items}
          projects={projects.map((p) => ({
            id: p.id,
            name: p.name,
            companyId: p.companyId,
          }))}
          milestones={milestones}
          teamUsers={teamUsers}
          canManage={user.role === "super_admin"}
        />
      )}
    </div>
  );
}

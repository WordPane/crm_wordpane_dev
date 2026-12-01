import { RelatedRecordLink } from "@/components/related-record-link";
import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { ArrowLeft, Clock, Paperclip } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  DemandCategoryChip,
  DemandStatusChip,
  PriorityChip,
} from "@/components/chips";
import { DemandThread } from "@/components/support/demand-thread";
import { DemandTriage } from "@/components/support/demand-triage";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ForbiddenError, requireUser } from "@/lib/access/permissions";
import { demandSla } from "@/lib/demand-sla";
import { teamUsersOfCompany } from "@/lib/notifications";
import { listScopedMilestones } from "@/lib/queries/demands";
import { listProjects } from "@/lib/queries/projects";
import {
  getTeamDemand,
  listDemandMessages,
  listReplyTemplates,
} from "@/lib/queries/support";
import { listTeamSelectOptions } from "@/lib/queries/team";
import { formatDateTime, formatFileSize } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Demanda" };

export default async function AdminDemandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "demandas");
  const { id } = await params;

  let detail;
  try {
    detail = await getTeamDemand(user, id);
  } catch (error) {
    if (error instanceof ForbiddenError) notFound();
    throw error;
  }
  if (!detail) notFound();
  const { demand, company, project, author } = detail;

  const canTasks = hasTeamModule(user, "tarefas");
  const [messages, templates, projects, milestones, teamUsers, eligibleIds] = await Promise.all([
    listDemandMessages(demand.id, true),
    listReplyTemplates(),
    canTasks || user.role === "super_admin" ? listProjects(user) : [],
    canTasks ? listScopedMilestones(user) : [],
    listTeamSelectOptions(user),
    teamUsersOfCompany(company.id),
  ]);

  const sla = demandSla(demand, new Date());
  const closed = demand.status === "concluida" || demand.status === "recusada";

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href="/admin/demandas"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para demandas
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title">{demand.title}</h1>
          <DemandStatusChip status={demand.status} />
          <DemandCategoryChip category={demand.category} />
          <PriorityChip priority={demand.priority} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Pedido do cliente</CardTitle>
              <CardDescription>
                Enviado por {author?.name ?? "—"} em {formatDateTime(demand.createdAt)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                {demand.description}
              </p>
              {detail.attachments.length > 0 && (
                <ul className="space-y-1.5">
                  {detail.attachments.map((file) => (
                    <li key={file.id}>
                      <a
                        href={`/api/files/${file.id}`}
                        className="inline-flex max-w-full items-center gap-2 text-sm text-primary hover:underline"
                      >
                        <Paperclip className="size-3.5 shrink-0" />
                        <span className="truncate">{file.fileName}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {formatFileSize(file.fileSize)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Conversa</CardTitle>
              <CardDescription>
                Respostas chegam ao cliente no portal e por notificação. Notas
                internas ficam só com a equipe.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DemandThread
                demandId={demand.id}
                messages={messages}
                viewer="team"
                currentUserId={user.id}
                isSuperAdmin={user.role === "super_admin"}
                templates={templates.map((t) => ({ id: t.id, title: t.title, body: t.body }))}
                templateVars={{
                  cliente: author?.name.split(" ")[0] ?? "",
                  empresa: company.name,
                  demanda: demand.title,
                }}
                closed={closed}
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="self-start">
            <CardHeader>
              <CardTitle>Detalhes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <DemandTriage
                canTasks={canTasks}
                demand={demand}
                projects={projects
                  .filter((p) => p.companyId === company.id)
                  .map((p) => ({ id: p.id, name: p.name }))}
                milestones={milestones}
                teamUsers={teamUsers}
                assignees={teamUsers.filter((u) => eligibleIds.includes(u.id))}
              />
              <Separator />
              <dl className="space-y-2.5 text-sm">
                <div>
                  <dt className="text-muted-foreground">{demand.firstResponseAt ? "Primeira resposta" : "Prazo de primeira resposta"}</dt>
                  <dd className={sla.responseOverdue ? "text-destructive" : undefined}>{formatDateTime(demand.firstResponseAt ?? sla.responseDue)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{demand.resolvedAt ? "Concluída em" : "Prazo de solução"}</dt>
                  <dd className={sla.resolutionOverdue ? "text-destructive" : undefined}>{formatDateTime(demand.resolvedAt ?? sla.resolutionDue)}</dd>
                </div>
                {demand.satisfaction !== null && <div>
                  <dt className="text-muted-foreground">Avaliação do atendimento</dt><dd>{demand.satisfaction} de 5</dd>
                </div>}
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Empresa</dt>
                  <dd className="text-right">
                    <RelatedRecordLink enabled={hasTeamModule(user, "clientes")} href={`/admin/clientes/${company.id}`} className="hover:text-primary">
                      {company.name}
                    </RelatedRecordLink>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Projeto</dt>
                  <dd className="text-right">
                    {project ? (
                      <RelatedRecordLink enabled={hasTeamModule(user, "projetos")} href={`/admin/projetos/${project.id}`} className="hover:text-primary">
                        {project.name}
                      </RelatedRecordLink>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Mensagens</dt>
                  <dd>{messages.filter((m) => !m.internal).length}</dd>
                </div>
              </dl>
              <Separator />
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="size-3.5" />
                Atualizada em {formatDateTime(demand.updatedAt)}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

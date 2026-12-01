import { projectRequestData } from "@/lib/queries/milestone-requests";
import { RelatedRecordLink } from "@/components/related-record-link";
import { companyPageScope } from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { ArrowLeft, Building2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActivityTimeline } from "@/components/activities/activity-timeline";
import { AttachmentList } from "@/components/attachments/attachment-list";
import { PriorityChip } from "@/components/chips";
import { ProjectLinksSection } from "@/components/links/project-links-section";
import { MilestonesSection } from "@/components/projects/milestones-section";
import { ProjectComments } from "@/components/projects/project-comments";
import { ProjectDeleteButton } from "@/components/projects/project-delete-button";
import { ProjectForm } from "@/components/projects/project-form";
import { ProjectMembersSection } from "@/components/projects/project-members-section";
import { ProjectPlanSection } from "@/components/projects/project-plan-section";
import { ProjectStatusMenu } from "@/components/projects/project-status-menu";
import { ProjectTasksSection } from "@/components/projects/project-tasks-section";
import { ProjectTimeSection } from "@/components/time/project-time-section";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { RecordSummary } from "@/components/records/record-summary";
import { RecordTabs } from "@/components/records/record-tabs";
import { TabsContent } from "@/components/ui/tabs";
import {
  ForbiddenError,
  requireUser,
} from "@/lib/access/permissions";
import { listProjectActivities } from "@/lib/queries/activities";
import {
  listProjectAttachments,
  listProjectTaskAttachments,
} from "@/lib/queries/attachments";
import { listCompanies } from "@/lib/queries/companies";
import {
  listMentionableTasks,
  listMentionableUsers,
  listProjectComments,
} from "@/lib/queries/comments";
import { listProjectLinks } from "@/lib/queries/links";
import {
  getProjectPlanBalance,
  listActiveMaintenancePlans,
} from "@/lib/queries/maintenance";
import { getProject, listActiveProjectStatuses } from "@/lib/queries/projects";
import { listActiveTaskStatuses } from "@/lib/queries/tasks";
import { listEligibleTaskAssignees } from "@/lib/tasks/assignees";
import { listTeamSelectOptions } from "@/lib/queries/team";
import { listProjectTemplateOptions } from "@/lib/queries/templates";
import { getProjectTime } from "@/lib/queries/time";
import { isTaskCompleted } from "@/lib/tasks/completion";
import { businessToday, formatDate } from "@/lib/utils/format";
import { formatMinutes } from "@/lib/validations/time";
import { projectToFormValues, projectTypeLabels } from "@/lib/validations/project";

export const metadata: Metadata = { title: "Detalhes do projeto" };

const TABS = [
  "visao",
  "etapas",
  "tarefas",
  "horas",
  "timeline",
  "arquivos",
  "links",
  "conversa",
] as const;
type TabValue = (typeof TABS)[number];

function isTab(value: string | undefined): value is TabValue {
  return TABS.includes(value as TabValue);
}

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "projetos");

  const { id } = await params;
  const { tab } = await searchParams;
  const tabValue = Array.isArray(tab) ? tab[0] : tab;
  const canTasks = hasTeamModule(user, "tarefas");
  const canFinance = hasTeamModule(user, "financeiro");
  const allowedTabs = TABS.filter((tab) => canTasks || (tab !== "horas" && tab !== "tarefas"));
  const hasExplicitTab = isTab(tabValue) && allowedTabs.includes(tabValue);
  const activeTab: TabValue = hasExplicitTab ? tabValue : "visao";

  let detail;
  try {
    detail = await getProject(user, id);
  } catch (error) {
    if (error instanceof ForbiddenError) notFound();
    throw error;
  }
  if (!detail) notFound();

  const { project, company, status, owner, members, milestones, tasks } = detail;
  const clientIds = await companyPageScope(user);
  const canOpenCompany = clientIds === null || clientIds.includes(company.id);

  const [
    projectRequests,
    statuses,
    taskStatuses,
    teamUsers,
    taskAssigneeOptions,
    companies,
    projectActivities,
    projectAttachments,
    taskAttachments,
    projectLinks,
    templates,
    planBalance,
    maintenancePlans,
    projectComments,
    mentionableUsers,
    mentionableTasks,
    projectTime,
  ] = await Promise.all([
    projectRequestData(user, project),
    listActiveProjectStatuses(user),
    listActiveTaskStatuses(user),
    listTeamSelectOptions(user),
    canTasks ? listEligibleTaskAssignees(project.id) : [],
    listCompanies(user),
    listProjectActivities(user, project.id),
    listProjectAttachments(user, project.id),
    canTasks ? listProjectTaskAttachments(user, project.id) : [],
    listProjectLinks(user, project.id),
    listProjectTemplateOptions(user),
    canFinance ? getProjectPlanBalance(user, project.id) : null,
    canFinance ? listActiveMaintenancePlans(user) : [],
    listProjectComments(user, project.id),
    listMentionableUsers(project.id, project.companyId),
    canTasks ? listMentionableTasks(project.id) : [],
    canTasks ? getProjectTime(user, project.id) : null,
  ]);

  const totalTasks = tasks.length;
  const doneTasks = tasks.filter(isTaskCompleted).length;
  const percent =
    totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const pendingRequest = projectRequests.history.find(request => !request.closedAt && request.response);
  const awaitingClient = projectRequests.history.find(request => !request.closedAt && !request.response);
  const upcomingMilestone = milestones.filter(m => m.status !== "concluida" && m.dueDate)
    .sort((left, right) => left.dueDate!.localeCompare(right.dueDate!))[0];
  const tabs = [
    { id: "visao", label: "Visão geral" },
    { id: "etapas", label: "Etapas" },
    { id: "tarefas", label: "Tarefas" },
    { id: "horas", label: "Horas", badge: projectTime?.summary.unbilledMinutes ? formatMinutes(projectTime.summary.unbilledMinutes) : undefined, secondary: true },
    { id: "timeline", label: "Timeline", secondary: true },
    { id: "arquivos", label: "Arquivos", secondary: true },
    { id: "links", label: "Links", secondary: true },
    { id: "conversa", label: "Conversa" },
  ].filter(section => allowedTabs.includes(section.id as TabValue));
  const action = pendingRequest ?? awaitingClient;

  return (
    <div className="min-w-0 space-y-6">
      {/* ─── Header ─── */}
      <div className="space-y-3">
        <Link
          href="/admin/projetos"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para projetos
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title">{project.name}</h1>
          <ProjectStatusMenu
            projectId={project.id}
            current={status}
            statuses={statuses}
          />
          <PriorityChip priority={project.priority} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <RelatedRecordLink enabled={canOpenCompany}
            href={`/admin/clientes/${company.id}`}
            className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
          >
            <Building2 className="size-4" />
            {company.name}
          </RelatedRecordLink>
          <span>{projectTypeLabels[project.type]}</span>
        </div>
      </div>
      <RecordSummary fields={[
        { label: "Responsável", value: owner?.name ?? "—" },
        { label: "Prazo do projeto", value: formatDate(project.dueDate) },
        ...(canTasks ? [{ label: "Progresso", value: `${percent}% · ${doneTasks}/${totalTasks} tarefas` }] : []),
        { label: "Próxima ação", value: action ? <Link className="hover:text-primary" href={`?tab=etapas#pedido-${action.id}`}>
          {action.response ? "Revisar resposta do cliente" : `Aguardando cliente até ${formatDate(action.dueDate)}`}
        </Link> : upcomingMilestone ? <Link className="hover:text-primary" href="?tab=etapas">
          {upcomingMilestone.name} · {formatDate(upcomingMilestone.dueDate)}
        </Link> : "—" },
      ]} />
      <RecordTabs key={tabValue ?? ""} tabs={tabs} initialTab={activeTab} hasExplicitTab={hasExplicitTab}
        preferenceKey="view:project-tab" label="Seções do projeto">
        <TabsContent value="visao" className="space-y-6 pt-4">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Descrição</CardTitle>
              </CardHeader>
              <CardContent>
                {project.description ? (
                  <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                    {project.description}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Sem descrição cadastrada.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Progresso geral</CardTitle>
                <CardDescription>
                  {doneTasks} de {totalTasks} tarefas concluídas
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-3">
                  <Progress value={percent} className="flex-1" />
                  <span className="text-sm font-medium tabular-nums">
                    {percent}%
                  </span>
                </div>
                <dl className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Início</dt>
                    <dd>{formatDate(project.startDate)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Prazo</dt>
                    <dd>{formatDate(project.dueDate)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Concluído em</dt>
                    <dd>{formatDate(project.completedAt)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Etapas</dt>
                    <dd>{milestones.length}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          </div>

          {canFinance && (<ProjectPlanSection
            canOpenCompany={canOpenCompany}
            projectId={project.id}
            companyId={company.id}
            balance={planBalance}
            plans={maintenancePlans}
          />)}

          <Card>
            <CardHeader>
              <CardTitle>Editar projeto</CardTitle>
              <CardDescription>
                Atualize os dados cadastrais do projeto.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProjectForm
                mode="edit"
                projectId={project.id}
                companies={companies.map((c) => ({
                  id: c.id,
                  name: c.nomeFantasia || c.razaoSocial,
                }))}
                statuses={statuses}
                teamUsers={teamUsers}
                defaultValues={projectToFormValues(project)}
              />
              {user.role === "super_admin" && (
                <div className="mt-8 border-t border-border pt-5">
                  <h3 className="text-sm font-semibold text-destructive">
                    Zona de perigo
                  </h3>
                  <p className="mt-1 mb-3 text-xs text-muted-foreground">
                    A exclusão remove etapas, tarefas e checklists em cascade.
                  </p>
                  <ProjectDeleteButton
                    projectId={project.id}
                    projectName={project.name}
                  />
                </div>
              )}
            </CardContent>
          </Card>

          <ProjectMembersSection
            projectId={project.id}
            members={members}
            teamUsers={teamUsers}
          />
        </TabsContent>

        <TabsContent value="etapas" className="pt-4">
          <MilestonesSection
            requests={projectRequests}
            projectId={project.id}
            milestones={milestones}
            teamUsers={teamUsers}
            templates={templates}
          />
        </TabsContent>

        {canTasks && (<TabsContent value="tarefas" className="pt-4">
          <ProjectTasksSection
            projectId={project.id}
            milestones={milestones.map((m) => ({ id: m.id, name: m.name }))}
            tasks={tasks}
            recurrences={detail.recurrences}
            statuses={taskStatuses}
            teamUsers={taskAssigneeOptions}
            currentUserId={user.id}
          />
        </TabsContent>)}

        {projectTime && (<TabsContent value="horas" className="pt-4">
          <ProjectTimeSection
            projectId={project.id}
            projectName={project.name}
            entries={projectTime.entries}
            summary={projectTime.summary}
            canBill={canFinance}
            hourlyRateCents={canFinance ? projectTime.hourlyRateCents : null}
            tasks={tasks.map((t) => ({ id: t.id, title: t.title }))}
            today={businessToday()}
            currentUserId={user.id}
            isSuperAdmin={user.role === "super_admin"}
          />
        </TabsContent>)}

        <TabsContent value="timeline" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Timeline do projeto</CardTitle>
              <CardDescription>
                Atividades registradas no projeto, da mais recente à mais
                antiga.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActivityTimeline activities={projectActivities} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="arquivos" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Arquivos do projeto</CardTitle>
              <CardDescription>
                Documentos e anexos gerais do projeto.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AttachmentList
                attachments={projectAttachments}
                projectId={project.id}
                currentUserId={user.id}
                currentUserRole={user.role}
              />
            </CardContent>
          </Card>

          {canTasks && (<Card>
            <CardHeader>
              <CardTitle>Anexos das tarefas</CardTitle>
              <CardDescription>
                Arquivos enviados nas tarefas deste projeto.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AttachmentList
                attachments={taskAttachments}
                currentUserId={user.id}
                currentUserRole={user.role}
                readOnly
              />
            </CardContent>
          </Card>)}
        </TabsContent>

        <TabsContent value="links" className="pt-4">
          <ProjectLinksSection projectId={project.id} links={projectLinks} />
        </TabsContent>

        <TabsContent value="conversa" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Conversa do projeto</CardTitle>
              <CardDescription>
                Troque mensagens, links e menções com a equipe e clientes.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProjectComments
                projectId={project.id}
                comments={projectComments}
                currentUserId={user.id}
                currentUserRole={user.role}
                mentionableUsers={mentionableUsers}
                mentionableTasks={mentionableTasks}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </RecordTabs>
    </div>
  );
}

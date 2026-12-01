import { RelatedRecordLink } from "@/components/related-record-link";
import { companyPageScope } from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import { isTaskCompleted } from "@/lib/tasks/completion";
import type { Metadata } from "next";
import { ArrowLeft, ChevronRight, Clock } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActivityTimeline } from "@/components/activities/activity-timeline";
import { AttachmentList } from "@/components/attachments/attachment-list";
import { PriorityChip, StatusColorChip } from "@/components/chips";
import { TaskComments } from "@/components/comments/task-comments";
import { TaskChecklist } from "@/components/tasks/task-checklist";
import { TaskDeleteButton } from "@/components/tasks/task-delete-button";
import { TaskDependencies } from "@/components/tasks/task-dependencies";
import { TaskEditDialog } from "@/components/tasks/task-edit-dialog";
import { TaskSidebarControls } from "@/components/tasks/task-sidebar-controls";
import { TaskTimerButton } from "@/components/time/task-timer-button";
import { TimeEntriesList } from "@/components/time/time-entries-list";
import { TimeEntryForm } from "@/components/time/time-entry-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  ForbiddenError,
  requireUser,
} from "@/lib/access/permissions";
import { listTaskActivities } from "@/lib/queries/activities";
import { listTaskAttachments } from "@/lib/queries/attachments";
import {
  listMentionableTasks,
  listMentionableUsers,
  listTaskComments,
} from "@/lib/queries/comments";
import {
  getTask,
  listActiveTaskStatuses,
  listProjectMilestonesForTask,
  listProjectTasksForDependencies,
  listTaskDependencies,
  listTaskDependents,
} from "@/lib/queries/tasks";
import { listEligibleTaskAssignees } from "@/lib/tasks/assignees";
import { getRunningTimer, listTaskTimeEntries } from "@/lib/queries/time";
import {
  businessToday,
  formatDate,
  formatDateTime,
  isOverdue,
} from "@/lib/utils/format";
import { formatMinutes } from "@/lib/validations/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Detalhes da tarefa" };

export default async function TaskDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "tarefas");

  const { id } = await params;
  const { from } = await searchParams;
  const canProjects = hasTeamModule(user, "projetos");
  const fromProject = canProjects && (Array.isArray(from) ? from[0] : from) === "projeto";

  let detail;
  try {
    detail = await getTask(user, id);
  } catch (error) {
    if (error instanceof ForbiddenError) notFound();
    throw error;
  }
  if (!detail) notFound();

  const { task, project, company, status, creator, checklist } = detail;

  const [
    statuses,
    teamUsers,
    comments,
    taskAttachments,
    taskActivities,
    projectMilestones,
    mentionableUsers,
    mentionableTasks,
    dependencies,
    dependents,
    availableDependencyTasks,
    timeEntries,
    runningTimer,
  ] = await Promise.all([
    listActiveTaskStatuses(user),
    listEligibleTaskAssignees(project.id),
    listTaskComments(user, task.id),
    listTaskAttachments(user, task.id),
    listTaskActivities(user, task.id),
    listProjectMilestonesForTask(user, project.id),
    listMentionableUsers(project.id, company.id, task.visibleToClient),
    listMentionableTasks(project.id, task.visibleToClient),
    listTaskDependencies(task.id),
    listTaskDependents(task.id),
    listProjectTasksForDependencies(project.id, task.id),
    listTaskTimeEntries(user, task.id),
    getRunningTimer(user),
  ]);

  const trackedMinutes = timeEntries
    .filter((e) => e.endedAt)
    .reduce((sum, e) => sum + e.minutes, 0);

  const clientIds = await companyPageScope(user);
  const canOpenCompany = clientIds === null || clientIds.includes(company.id);
  const overdue = !isTaskCompleted({ completedAt: task.completedAt, status }) && isOverdue(task.dueDate);
  const backHref = fromProject
    ? `/admin/projetos/${project.id}?tab=tarefas`
    : "/admin/tarefas";
  const backLabel = fromProject
    ? "Voltar para as tarefas do projeto"
    : "Voltar para tarefas";

  return (
    <div className="space-y-6">
      {/* ─── Header ─── */}
      <div className="space-y-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {backLabel}
        </Link>
        <nav className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <RelatedRecordLink enabled={canProjects}
            href={
              fromProject
                ? `/admin/projetos/${project.id}?tab=tarefas`
                : `/admin/projetos/${project.id}`
            }
            className="transition-colors hover:text-foreground"
          >
            {project.name}
          </RelatedRecordLink>
          <ChevronRight className="size-3.5" />
          <span className="text-foreground">{task.title}</span>
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{task.title}</h1>
            {status && <StatusColorChip name={status.name} color={status.color} />}
            <PriorityChip priority={task.priority} />
            {task.origin === "demanda_cliente" && (
              <span className="chip border-amber-400/30 bg-amber-400/10 text-amber-700 dark:text-amber-300">
                Demanda do cliente
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <TaskEditDialog
              taskId={task.id}
              assignees={detail.assignees}
              assigneeOptions={teamUsers}
              title={task.title}
              description={task.description ?? ""}
              priority={task.priority}
              dueDate={task.dueDate ?? ""}
            />
            <TaskDeleteButton
              taskId={task.id}
              title={task.title}
              backHref={backHref}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* ─── Coluna principal ─── */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Descrição</CardTitle>
            </CardHeader>
            <CardContent>
              {task.description ? (
                <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                  {task.description}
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
              <CardTitle>Subtarefas</CardTitle>
              <CardDescription>
                Divida a entrega em partes, com responsável e prazo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TaskChecklist
                taskId={task.id}
                items={checklist}
                teamUsers={teamUsers.map((u) => ({ id: u.id, name: u.name }))}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Horas</CardTitle>
                <CardDescription>
                  {formatMinutes(trackedMinutes)} registradas nesta tarefa.
                </CardDescription>
              </div>
              <TaskTimerButton
                taskId={task.id}
                runningStartedAt={
                  runningTimer?.taskId === task.id
                    ? runningTimer.startedAt.toISOString()
                    : null
                }
              />
            </CardHeader>
            <CardContent className="space-y-4">
              <TimeEntryForm
                projectId={project.id}
                taskId={task.id}
                today={businessToday()}
              />
              <TimeEntriesList
                entries={timeEntries}
                currentUserId={user.id}
                isSuperAdmin={user.role === "super_admin"}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Dependências</CardTitle>
              <CardDescription>
                Tarefas que devem ser concluídas antes desta.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TaskDependencies
                taskId={task.id}
                dependencies={dependencies}
                availableTasks={availableDependencyTasks}
              />
            </CardContent>
          </Card>

          {dependents.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Tarefas dependentes</CardTitle>
                <CardDescription>
                  Tarefas que só poderão ser concluídas após esta.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1">
                  {dependents.map((dep) => (
                    <li key={dep.id} className="flex items-center gap-2">
                      <span
                        className={cn(
                          "size-2 rounded-full",
                          dep.completed ? "bg-emerald-400" : "bg-amber-400",
                        )}
                      />
                      <Link
                        href={`/admin/tarefas/${dep.id}`}
                        className={cn(
                          "text-sm hover:text-primary",
                          dep.completed &&
                            "text-muted-foreground line-through",
                        )}
                      >
                        {dep.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Comentários</CardTitle>
              <CardDescription>
                Conversa da equipe e do cliente sobre esta tarefa.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TaskComments
                taskId={task.id}
                comments={comments}
                currentUserId={user.id}
                currentUserRole={user.role}
                mentionableUsers={mentionableUsers}
                mentionableTasks={mentionableTasks}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Histórico</CardTitle>
              <CardDescription>
                Eventos registrados nesta tarefa.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActivityTimeline activities={taskActivities} />
            </CardContent>
          </Card>
        </div>

        {/* ─── Coluna lateral ─── */}
        <div className="space-y-6">
          <Card className="self-start">
            <CardHeader>
              <CardTitle>Detalhes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <TaskSidebarControls
                taskId={task.id}
                assignees={detail.assignees}
                statusId={task.statusId}
                milestoneId={task.milestoneId}
                milestones={projectMilestones}
                visibleToClient={task.visibleToClient}
                statuses={statuses}
                teamUsers={teamUsers}
              />

              <Separator />

              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Prazo</dt>
                  <dd className={cn(overdue && "font-medium text-red-700 dark:text-red-300")}>
                    {formatDate(task.dueDate)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Empresa</dt>
                  <dd>
                    <RelatedRecordLink enabled={canOpenCompany}
                      href={`/admin/clientes/${company.id}`}
                      className="transition-colors hover:text-primary"
                    >
                      {company.name}
                    </RelatedRecordLink>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Origem</dt>
                  <dd>
                    {task.origin === "demanda_cliente"
                      ? "Demanda do cliente"
                      : "Interna"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Concluída em</dt>
                  <dd>{formatDate(task.completedAt)}</dd>
                </div>
              </dl>

              <Separator />

              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="size-3.5" />
                Criada por {creator?.name ?? "—"} em {formatDateTime(task.createdAt)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Arquivos</CardTitle>
              <CardDescription>
                Anexos enviados pela equipe ou pelo cliente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AttachmentList
                attachments={taskAttachments}
                taskId={task.id}
                currentUserId={user.id}
                currentUserRole={user.role}
                layout="list"
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

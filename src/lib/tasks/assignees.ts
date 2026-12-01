import { and, asc, eq, inArray, isNull, or, sql, type SQLWrapper } from "drizzle-orm";

import { ForbiddenError, type SessionUser } from "@/lib/access/permissions";
import { companyInPortfolio } from "@/lib/access/company-portfolio";
import { db, type DB } from "@/lib/db";
import { projectMembers, projects, taskAssignees, taskRecurrenceAssignees, taskRecurrenceRules, tasks, users } from "@/lib/db/schema";

export type TaskAssignee = { id: string; name: string };

export function taskAssignedTo(userId: string | SQLWrapper) {
  return sql<boolean>`(coalesce(${tasks.ownerId} = ${userId}, false) OR EXISTS (
    SELECT 1 FROM ${taskAssignees} WHERE ${taskAssignees.taskId} = ${tasks.id} AND ${taskAssignees.userId} = ${userId}
  ))`;
}

export function taskHasAssignees() {
  return sql<boolean>`(${tasks.ownerId} IS NOT NULL OR EXISTS (
    SELECT 1 FROM ${taskAssignees} WHERE ${taskAssignees.taskId} = ${tasks.id}
  ))`;
}

// As subconsultas mantêm uma linha por tarefa, inclusive em calendários e contagens.
function assigneeList(owner: SQLWrapper, extras: SQLWrapper) {
  return sql<TaskAssignee[]>`(SELECT coalesce(jsonb_agg(jsonb_build_object('id', ${users.id}, 'name', ${users.name})
    ORDER BY ${users.name}, ${users.id}), '[]'::jsonb)
    FROM ${users} WHERE ${users.id} IN (SELECT ${owner} UNION ALL ${extras}))`;
}

export const taskAssigneeList = assigneeList(tasks.ownerId, sql`SELECT ${taskAssignees.userId} FROM ${taskAssignees}
  WHERE ${taskAssignees.taskId} = ${tasks.id}`);
export const ruleAssigneeList = assigneeList(taskRecurrenceRules.ownerId, sql`SELECT ${taskRecurrenceAssignees.userId}
  FROM ${taskRecurrenceAssignees} WHERE ${taskRecurrenceAssignees.ruleId} = ${taskRecurrenceRules.id}`);

/** Deve coincidir com o acesso ao módulo Tarefas e ao projeto da linha avaliada. */
export function eligibleTaskAssignee(projectId: SQLWrapper | string, companyId: SQLWrapper | string) {
  return and(eq(users.status, "active"), isNull(users.deletedAt), or(eq(users.role, "super_admin"), and(
    eq(users.role, "admin"),
    or(isNull(users.allowedModules), sql`'tarefas' = ANY(${users.allowedModules})`),
    or(companyInPortfolio(users.id, users.companyAccessMode, companyId), and(eq(users.companyAccessMode, "legacy"),
      sql`EXISTS (SELECT 1 FROM ${projectMembers} WHERE ${projectMembers.projectId} = ${projectId} AND ${projectMembers.userId} = ${users.id})`)),
  )));
}

/** Recebe projetos já autorizados para o operador. Em lote, retorna a interseção. */
export async function listEligibleTaskAssignees(projectId: string | string[], connection: Pick<DB, "select"> = db) {
  const ids = [...new Set(Array.isArray(projectId) ? projectId : [projectId])];
  if (!ids.length) return [];
  return connection.select({ id: users.id, name: users.name }).from(users)
    .innerJoin(projects, eligibleTaskAssignee(projects.id, projects.companyId))
    .where(inArray(projects.id, ids)).groupBy(users.id, users.name)
    .having(sql`count(*) = ${ids.length}`).orderBy(asc(users.name), asc(users.id));
}

type TaskTx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type ProjectRef = { id: string; companyId: string };

export async function validateTaskAssignees(tx: TaskTx, project: ProjectRef, ids: string[], sessionVersion?: number) {
  if (!ids.length) return;
  // Equipe bloqueia users ao editar a carteira. O modo legado considera ainda a participação no projeto.
  await tx.select({ id: users.id }).from(users).where(inArray(users.id, ids)).orderBy(asc(users.id)).for("share");
  await tx.select({ id: projectMembers.id }).from(projectMembers)
    .where(and(eq(projectMembers.projectId, project.id), inArray(projectMembers.userId, ids)))
    .orderBy(asc(projectMembers.userId)).for("share");
  const eligible = await tx.select({ id: users.id }).from(users).where(and(
    inArray(users.id, ids),
    sessionVersion !== undefined ? eq(users.sessionVersion, sessionVersion) : undefined,
    eligibleTaskAssignee(project.id, project.companyId),
  ));
  if (eligible.length !== ids.length) {
    throw new ForbiddenError("Escolha membros ativos com acesso às tarefas deste projeto.");
  }
}

/** Revalida o operador e a empresa atual do projeto na mesma transação da atribuição. */
export async function lockTaskProject(tx: TaskTx, user: SessionUser, projectId: string) {
  const [project] = await tx.select({ id: projects.id, companyId: projects.companyId, name: projects.name })
    .from(projects).where(eq(projects.id, projectId)).for("share");
  if (!project) throw new ForbiddenError("Projeto não encontrado.");
  await validateTaskAssignees(tx, project, [user.id], user.sessionVersion ?? 0);
  return project;
}

export async function insertExtraTaskAssignees(tx: TaskTx, taskId: string, ids: string[]) {
  if (ids.length > 1) {
    await tx.insert(taskAssignees).values(ids.slice(1).map(userId => ({ taskId, userId })));
  }
}

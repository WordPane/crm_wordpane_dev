import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";

import {
  requireTeam,
  requireTeamCompanyAccess,
  visibleCompanyIds,
  type SessionUser,
} from "@/lib/access/permissions";
import { demandSla } from "@/lib/demand-sla";
import { db } from "@/lib/db";
import {
  attachments,
  companies,
  demands,
  milestones,
  projects,
  tasks,
  users,
  type Demand,
} from "@/lib/db/schema";
import { demandQueueCondition, firstResponseOrder } from "@/lib/queries/operational-filters";
import type { DemandQueueFilter } from "@/lib/validations/demand";
import { demandThreadInfo, type DemandThreadInfo } from "@/lib/queries/support";

export type DemandAttachmentItem = {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string | null;
};

export type DemandListItem = {
  id: string;
  title: string;
  description: string;
  category: Demand["category"];
  priority: Demand["priority"];
  status: Demand["status"];
  sla: ReturnType<typeof demandSla>;
  assigneeId: string | null;
  taskId: string | null;
  projectId: string | null;
  projectName: string | null;
  createdAt: Date;
  companyId: string;
  companyName: string;
  authorName: string | null;
  /** Anexos enviados pelo cliente junto com a demanda. */
  attachments: DemandAttachmentItem[];
  /** Conversa: mensagens públicas e quem falou por último. */
  thread: DemandThreadInfo;
};

export type DemandListFilters = {
  queue?: DemandQueueFilter;
  status?: Demand["status"];
  companyId?: string;
  mine?: boolean;
};

/** Lista demandas dentro do escopo do usuário, com filtro opcional por status/empresa. */
export async function listDemands(
  user: SessionUser,
  filters: DemandListFilters = {},
): Promise<DemandListItem[]> {
  requireTeam(user);
  const scope = await visibleCompanyIds(user);
  if (scope && scope.length === 0) return [];

  const conditions: SQL[] = [];
  if (scope) conditions.push(inArray(demands.companyId, scope));
  if (filters.companyId)
    conditions.push(eq(demands.companyId, filters.companyId));
  if (filters.queue) conditions.push(demandQueueCondition(filters.queue));
  if (filters.mine) conditions.push(eq(demands.assigneeId, user.id));
  if (filters.status) conditions.push(eq(demands.status, filters.status));

  const rows = await db
    .select({
      id: demands.id,
      title: demands.title,
      description: demands.description,
      category: demands.category,
      priority: demands.priority,
      status: demands.status,
      firstResponseAt: demands.firstResponseAt,
      resolutionStartedAt: demands.resolutionStartedAt,
      assigneeId: demands.assigneeId,
      taskId: tasks.id,
      projectId: projects.id,
      projectName: projects.name,
      createdAt: demands.createdAt,
      companyId: companies.id,
      companyName: sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
      authorName: users.name,
    })
    .from(demands)
    .innerJoin(companies, eq(demands.companyId, companies.id))
    .leftJoin(projects, and(eq(demands.projectId, projects.id), eq(projects.companyId, demands.companyId)))
    .leftJoin(tasks, and(eq(demands.taskId, tasks.id), sql`exists (
      select 1 from projects task_project where task_project.id = ${tasks.projectId}
        and task_project.company_id = ${demands.companyId}
    )`))
    .leftJoin(users, eq(demands.createdBy, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(...(filters.queue === "primeira-resposta" ? firstResponseOrder : [desc(demands.createdAt)]));

  if (rows.length === 0) return [];

  // Anexos enviados junto com as demandas (um por linha, agrupados aqui)
  const attachmentRows = await db
    .select({
      id: attachments.id,
      demandId: attachments.demandId,
      fileName: attachments.fileName,
      fileSize: attachments.fileSize,
      mimeType: attachments.mimeType,
    })
    .from(attachments)
    .where(
      inArray(
        attachments.demandId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(attachments.createdAt));

  const attachmentsByDemand = new Map<string, DemandAttachmentItem[]>();
  for (const file of attachmentRows) {
    if (!file.demandId) continue;
    const list = attachmentsByDemand.get(file.demandId) ?? [];
    list.push({
      id: file.id,
      fileName: file.fileName,
      fileSize: file.fileSize,
      mimeType: file.mimeType,
    });
    attachmentsByDemand.set(file.demandId, list);
  }

  const threads = await demandThreadInfo(rows.map((r) => r.id));

  const now = new Date();
  return rows.map((row) => ({
    ...row,
    sla: demandSla(row, now),
    attachments: attachmentsByDemand.get(row.id) ?? [],
    thread: threads.get(row.id) ?? { messageCount: 0, lastFrom: null },
  }));
}

/** Quantidade de demandas abertas no escopo (badge da página). */
export async function countOpenDemands(user: SessionUser): Promise<number> {
  requireTeam(user);
  const scope = await visibleCompanyIds(user);
  if (scope && scope.length === 0) return 0;

  const conditions: SQL[] = [demandQueueCondition("abertas")];
  if (scope) conditions.push(inArray(demands.companyId, scope));

  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(demands)
    .where(and(...conditions));
  return row?.value ?? 0;
}

/** Projetos da empresa, para o select do diálogo de conversão. */
export async function listCompanyProjectsForSelect(
  user: SessionUser,
  companyId: string,
): Promise<{ id: string; name: string }[]> {
  await requireTeamCompanyAccess(user, companyId);
  return db
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(eq(projects.companyId, companyId))
    .orderBy(asc(projects.name));
}

/** Etapas de todos os projetos das empresas visíveis (diálogo de conversão). */
export async function listScopedMilestones(
  user: SessionUser,
): Promise<{ id: string; name: string; projectId: string }[]> {
  requireTeam(user);
  const scope = await visibleCompanyIds(user);
  if (scope && scope.length === 0) return [];

  const conditions: SQL[] = [];
  if (scope) conditions.push(inArray(projects.companyId, scope));

  return db
    .select({
      id: milestones.id,
      name: milestones.name,
      projectId: milestones.projectId,
    })
    .from(milestones)
    .innerJoin(projects, eq(milestones.projectId, projects.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(milestones.position), asc(milestones.createdAt));
}

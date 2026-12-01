import { and, asc, desc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { companyInPortfolio } from "@/lib/access/company-portfolio";
import { assertProjectAccess, ForbiddenError, type SessionUser } from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { db } from "@/lib/db";
import { milestoneRequests as requests, milestones, projects, users } from "@/lib/db/schema";
import { businessToday } from "@/lib/utils/format";

/** Preferir o responsável do projeto e, na ausência, um responsável com acesso atual à etapa. */
export const requestReviewer = sql<string | null>`(select u.id from users u where u.status = 'active' and u.deleted_at is null and (
  u.role = 'super_admin' or (u.role = 'admin' and (u.allowed_modules is null or 'projetos' = any(u.allowed_modules))
  and (${companyInPortfolio(sql`u.id`, sql`u.company_access_mode`, projects.companyId)} or (u.company_access_mode = 'legacy'
    and exists (select 1 from project_members pm where pm.project_id = ${projects.id} and pm.user_id = u.id)))))
  and (u.id in (${projects.ownerId}, ${milestones.ownerId}, ${requests.requestedBy}) or u.role = 'super_admin')
  order by case when u.id = ${projects.ownerId} then 0 when u.id = ${milestones.ownerId} then 1 when u.id = ${requests.requestedBy} then 2 else 3 end,
  u.created_at, u.id limit 1)`;

export async function projectRequestData(user: SessionUser, project: { id: string; companyId: string }) {
  const client = user.role === "client";
  if (client) {
    if (!user.companyId || user.companyId !== project.companyId) throw new ForbiddenError();
  } else {
    if (!hasTeamModule(user, "projetos")) throw new ForbiddenError();
    await assertProjectAccess(user, project);
  }
  const [history, contacts] = await Promise.all([
    db.select({ id: requests.id, milestoneId: requests.milestoneId, instruction: requests.instruction,
      dueDate: requests.dueDate, response: requests.response, closedAt: requests.closedAt, recipient: users.name })
      .from(requests).innerJoin(milestones, eq(milestones.id, requests.milestoneId))
      .innerJoin(projects, eq(projects.id, milestones.projectId))
      .leftJoin(users, eq(users.id, requests.recipientId))
      .where(and(eq(projects.id, project.id), eq(requests.companyId, project.companyId),
        eq(projects.companyId, requests.companyId), client ? eq(requests.recipientId, user.id) : undefined))
      .orderBy(desc(requests.createdAt), desc(requests.id)),
    client ? [] : db.select({ id: users.id, name: users.name, email: users.email }).from(users)
      .where(and(eq(users.companyId, project.companyId), eq(users.role, "client"), eq(users.status, "active"), isNull(users.deletedAt)))
      .orderBy(asc(users.name), asc(users.email)),
  ]);
  return { history, contacts };
}
export type ProjectRequestData = Awaited<ReturnType<typeof projectRequestData>>;
export async function listMyPendingClientRequests(user: SessionUser) {
  if (!hasTeamModule(user, "projetos")) return [];
  const rows = await db.select({ id: requests.id, title: milestones.name, context: projects.name, projectId: projects.id,
    dueDate: requests.dueDate, respondedAt: requests.respondedAt })
    .from(requests).innerJoin(milestones, eq(milestones.id, requests.milestoneId)).innerJoin(projects, eq(projects.id, milestones.projectId))
    .where(and(isNull(requests.closedAt), eq(requests.companyId, projects.companyId), eq(requestReviewer, user.id),
      or(isNotNull(requests.respondedAt), lt(requests.dueDate, businessToday())))).orderBy(asc(requests.dueDate), asc(requests.id));
  return rows.map(r => ({ id: r.id, title: r.title, context: r.context, dueDate: r.respondedAt ? null : r.dueDate,
    href: `/admin/projetos/${r.projectId}?tab=etapas#pedido-${r.id}`,
    actionLabel: r.respondedAt ? "Revisar resposta" : "Acompanhar solicitação" }));
}

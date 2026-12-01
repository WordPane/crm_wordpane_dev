"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireTeamModule } from "@/lib/access/module-guard";
import { assertProjectAccess, ForbiddenError, requireUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { milestoneRequests as requests, milestones, projects, users } from "@/lib/db/schema";
import { queueNotifications, emailNotificationRecipients, type NotificationInput } from "@/lib/notifications";
import { requestReviewer } from "@/lib/queries/milestone-requests";
import { businessToday } from "@/lib/utils/format";
import { actionError, type ActionResult } from "@/server/actions/utils";

const requestSchema = z.object({
  id: z.uuid(), milestoneId: z.uuid(), recipientId: z.uuid(), dueDate: z.iso.date("Informe um prazo válido."),
  instruction: z.string().trim().min(1, "Descreva o que o cliente precisa enviar.").max(3000),
});
function refresh(projectId: string) {
  revalidatePath(`/admin/projetos/${projectId}`);
  revalidatePath(`/portal/projetos/${projectId}`);
  revalidatePath("/admin/dashboard");
}
export async function requestMilestoneInput(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "projetos");
    const data = requestSchema.parse(input);
    const result = await db.transaction(async tx => {
      const [row] = await tx.select({ project: projects, milestone: milestones }).from(milestones)
        .innerJoin(projects, eq(projects.id, milestones.projectId)).where(eq(milestones.id, data.milestoneId)).for("update");
      if (!row) throw new ForbiddenError();
      await assertProjectAccess(user, row.project);
      const [existing] = await tx.select({ id: requests.id }).from(requests).where(and(eq(requests.id, data.id), eq(requests.milestoneId, data.milestoneId)));
      if (existing) return { projectId: row.project.id };
      if (row.milestone.status === "concluida" || row.milestone.status === "aguardando_cliente") return { error: "A etapa foi alterada. Atualize a página." };
      if (data.dueDate < businessToday()) return { error: "Escolha hoje ou uma data futura." };
      const [contact] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, data.recipientId),
        eq(users.role, "client"), eq(users.companyId, row.project.companyId), eq(users.status, "active"), isNull(users.deletedAt))).for("share");
      if (!contact) return { error: "Selecione um usuário ativo do portal desta empresa." };
      await tx.update(requests).set({ closedAt: new Date() }).where(and(eq(requests.milestoneId, data.milestoneId), isNull(requests.closedAt)));
      await tx.insert(requests).values({ ...data, companyId: row.project.companyId, requestedBy: user.id });
      await tx.update(milestones).set({ status: "aguardando_cliente", updatedAt: new Date() }).where(eq(milestones.id, data.milestoneId));
      const notice: NotificationInput = { type: "project.client_request", companyId: row.project.companyId,
        title: "Sua resposta foi solicitada em uma etapa do projeto", href: `/portal/projetos/${row.project.id}?tab=etapas#pedido-${data.id}` };
      const emails = await queueNotifications(tx, [contact.id], notice);
      return { projectId: row.project.id, notice, emails };
    });
    if (!result.projectId) return { error: result.error! };
    if (result.notice) await emailNotificationRecipients(result.emails, result.notice);
    refresh(result.projectId);
    return { success: true };
  } catch (error) { return actionError(error); }
}

export async function answerMilestoneRequest(id: string, answer: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    if (user.role !== "client" || !user.companyId) throw new ForbiddenError();
    const companyId = user.companyId;
    const response = z.string().trim().min(1, "Escreva sua resposta.").max(5000).parse(answer);
    const result = await db.transaction(async tx => {
      const [row] = await tx.select({ request: requests, projectId: projects.id, status: milestones.status,
        reviewerId: requestReviewer }).from(requests)
        .innerJoin(milestones, eq(milestones.id, requests.milestoneId)).innerJoin(projects, eq(projects.id, milestones.projectId))
        .innerJoin(users, eq(users.id, requests.recipientId))
        .where(and(eq(requests.id, id), eq(requests.recipientId, user.id), eq(requests.companyId, companyId),
          eq(projects.companyId, companyId), eq(users.companyId, companyId), eq(users.role, "client"), eq(users.status, "active"), isNull(users.deletedAt)))
        .for("update");
      if (!row) throw new ForbiddenError();
      if (row.request.response === response) return { projectId: row.projectId };
      if (row.status !== "aguardando_cliente" || row.request.closedAt || row.request.respondedAt) return { error: "A solicitação já foi encerrada ou respondida." };
      await tx.update(requests).set({ response, respondedAt: new Date() }).where(eq(requests.id, id));
      await tx.update(milestones).set({ status: "em_revisao", updatedAt: new Date() }).where(eq(milestones.id, row.request.milestoneId));
      const notice: NotificationInput = { type: "project.client_response", companyId,
        title: "Resposta do cliente disponível para revisão", href: `/admin/projetos/${row.projectId}?tab=etapas#pedido-${id}` };
      const emails = await queueNotifications(tx, row.reviewerId ? [row.reviewerId] : [], notice);
      return { projectId: row.projectId, emails, notice };
    });
    if (!result.projectId) return { error: result.error! };
    if (result.notice) await emailNotificationRecipients(result.emails, result.notice);
    refresh(result.projectId);
    return { success: true };
  } catch (error) { return actionError(error); }
}

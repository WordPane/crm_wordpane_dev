"use server";

import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireTeamModule } from "@/lib/access/module-guard";
import { assertCompanyAccess, requireUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { quoteFollowupEntries, quotes } from "@/lib/db/schema";
import { quoteFollowupOwner } from "@/lib/queries/quote-followups";
import { businessToday } from "@/lib/utils/format";
import { actionError, type ActionResult } from "@/server/actions/utils";

const followupSchema = z.object({
  quoteId: z.uuid(), entryId: z.uuid(), previousId: z.uuid().nullable(),
  dueDate: z.iso.date("Informe a data do próximo retorno."),
  note: z.string().trim().max(3000, "Use até 3.000 caracteres para o registro."),
});

export async function recordQuoteFollowup(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireTeamModule(user, "orcamentos");
    const data = followupSchema.parse(input);
    const result = await db.transaction(async tx => {
      const [quote] = await tx.select({ companyId: quotes.companyId, status: quotes.status, ownerId: quoteFollowupOwner })
        .from(quotes).where(eq(quotes.id, data.quoteId)).for("update");
      if (!quote) return { error: "Orçamento não encontrado." };
      await assertCompanyAccess(user, quote.companyId);
      if (user.role !== "super_admin" && quote.ownerId !== user.id) return { error: "Somente o responsável pelo retorno pode alterá-lo." };
      const [retry] = await tx.select({ id: quoteFollowupEntries.id }).from(quoteFollowupEntries)
        .where(and(eq(quoteFollowupEntries.id, data.entryId), eq(quoteFollowupEntries.quoteId, data.quoteId)));
      if (retry) return { success: true } as const;
      if (quote.status !== "sent") return { error: "Este orçamento já saiu do acompanhamento." };
      if (data.dueDate < businessToday()) return { error: "Escolha hoje ou uma data futura para o retorno." };
      const [last] = await tx.select({ id: quoteFollowupEntries.id }).from(quoteFollowupEntries)
        .where(eq(quoteFollowupEntries.quoteId, data.quoteId))
        .orderBy(desc(quoteFollowupEntries.createdAt), desc(quoteFollowupEntries.id)).limit(1);
      if ((last?.id ?? null) !== data.previousId) return { error: "O retorno mudou. Atualize a página para ver o registro mais recente." };
      await tx.insert(quoteFollowupEntries).values({
        id: data.entryId, quoteId: data.quoteId, actorId: user.id, note: data.note, dueDate: data.dueDate,
      });
      await tx.update(quotes).set({ followupOn: data.dueDate, updatedAt: new Date() }).where(eq(quotes.id, data.quoteId));
      return { success: true } as const;
    });
    if ("success" in result) {
      revalidatePath(`/admin/orcamentos/${data.quoteId}`);
      revalidatePath("/admin/dashboard");
      revalidatePath("/admin/agenda");
    }
    return result;
  } catch (error) {
    return actionError(error);
  }
}

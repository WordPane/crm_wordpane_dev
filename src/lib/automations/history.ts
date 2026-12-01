import "server-only";

import { desc, inArray } from "drizzle-orm";

import { requireSuperAdmin, type SessionUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { automationRuns, users } from "@/lib/db/schema";

export type AutomationKind = "quote-followup" | "billing-preview" | "maintenance-balance";
export type AutomationNotice = { userId: string; channel: "crm" | "email"; status: "sent" | "failed" };

type RunReport = { found: number; failures: number; notices: AutomationNotice[] };

export async function runAutomation<T>(kind: AutomationKind, execute: (report: RunReport) => Promise<T>): Promise<T> {
  const startedAt = new Date();
  const report: RunReport = { found: 0, failures: 0, notices: [] };
  try {
    return await execute(report);
  } catch (error) {
    report.failures += 1;
    throw error;
  } finally {
    try {
      await db.insert(automationRuns).values({ kind, startedAt, ...report });
    } catch (error) {
      console.error("Falha ao gravar execução da automação", kind, error);
    }
  }
}

export async function listAutomationRuns(user: SessionUser) {
  requireSuperAdmin(user);
  const rows = await db.select().from(automationRuns)
    .orderBy(desc(automationRuns.startedAt), desc(automationRuns.id)).limit(30);
  const ids = [...new Set(rows.flatMap(row => row.notices.map(notice => notice.userId)))];
  const recipients = ids.length
    ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids))
    : [];
  const names = new Map(recipients.map(person => [person.id, person.name]));
  return rows.map(row => ({
    ...row,
    notices: row.notices.map(notice => ({
      ...notice,
      name: names.get(notice.userId) ?? "Usuário removido",
    })),
  }));
}

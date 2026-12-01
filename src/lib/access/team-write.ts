import { and, eq, isNull, ne } from "drizzle-orm";

import { portfolioCompanyIds } from "@/lib/access/company-portfolio";
import { ForbiddenError, type SessionUser } from "@/lib/access/permissions";
import { hasTeamModule, type TeamModule } from "@/lib/access/team-modules";
import type { DB } from "@/lib/db";
import { users } from "@/lib/db/schema";

/** As edições de carteira bloqueiam esta mesma linha antes de substituir as atribuições. */
export async function lockTeamPortfolio(tx: Pick<DB, "select">, actor: SessionUser, module: TeamModule, lock: "share" | "update" = "share") {
  const [account] = await tx.select({
    id: users.id,
    role: users.role,
    mode: users.companyAccessMode,
    allowedModules: users.allowedModules,
  }).from(users).where(and(
    eq(users.id, actor.id), eq(users.sessionVersion, actor.sessionVersion ?? 0),
    ne(users.status, "suspended"), isNull(users.deletedAt),
  )).for(lock);
  if (!account || !hasTeamModule(account, module)) throw new ForbiddenError();
  // A segunda leitura já enxerga todas as atribuições de uma edição pela qual o lock esperou.
  const [row] = account.role !== "super_admin"
    ? await tx.select({ companyIds: portfolioCompanyIds }).from(users).where(eq(users.id, actor.id))
    : [];
  return { ...account, companyIds: row?.companyIds ?? [] };
}

export type TeamPortfolio = Awaited<ReturnType<typeof lockTeamPortfolio>>;

export function assertPortfolioCompany(account: TeamPortfolio, companyId: string) {
  if (account.role !== "super_admin" && !account.companyIds.includes(companyId)) throw new ForbiddenError();
}

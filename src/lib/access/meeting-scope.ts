import { and, eq, inArray, isNull, or, type SQL } from "drizzle-orm";

import { getAdminPortfolio } from "@/lib/access/company-portfolio";
import { inColumn, requireTeam, type SessionUser } from "@/lib/access/permissions";
import { deals, meetings } from "@/lib/db/schema";

/**
 * Reuniões: super admin vê todas; admin vê as que são dele (responsável
 * ou criador), as das empresas atribuídas e as das oportunidades dele.
 */
export async function meetingScope(user: SessionUser): Promise<SQL | undefined> {
  requireTeam(user);
  if (user.role === "super_admin") return undefined;
  const { mode, companyIds } = await getAdminPortfolio(user.id);
  const conditions: SQL[] = [
    eq(meetings.ownerId, user.id),
    eq(meetings.createdBy, user.id),
    eq(deals.ownerId, user.id),
    eq(deals.createdBy, user.id),
  ];
  if (companyIds.length > 0) {
    conditions.push(inArray(meetings.companyId, companyIds));
    conditions.push(inArray(deals.companyId, companyIds));
  }
  const visible = or(...conditions);
  if (mode === "legacy") return visible;
  // Mesmo com vínculos históricos divergentes, as duas empresas devem estar na carteira.
  return and(visible,
    or(isNull(meetings.companyId), inColumn(meetings.companyId, companyIds)),
    or(isNull(deals.companyId), inColumn(deals.companyId, companyIds)),
  );
}

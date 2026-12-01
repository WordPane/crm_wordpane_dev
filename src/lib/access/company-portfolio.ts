import { eq, sql, type SQLWrapper } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/lib/db";
import { adminCompanyAssignments, adminCompanyExclusions, companies, users, type CompanyAccessMode } from "@/lib/db/schema";

/** Política da empresa para uma linha de usuário admin, inclusive em consultas de destinatários. */
export function companyInPortfolio(adminId: SQLWrapper, mode: SQLWrapper, companyId: SQLWrapper | string) {
  return sql<boolean>`case when ${mode} = 'all' then not exists (
    select 1 from ${adminCompanyExclusions}
    where ${adminCompanyExclusions.adminId} = ${adminId} and ${adminCompanyExclusions.companyId} = ${companyId}
  ) else exists (
    select 1 from ${adminCompanyAssignments}
    where ${adminCompanyAssignments.adminId} = ${adminId} and ${adminCompanyAssignments.companyId} = ${companyId}
  ) end`;
}

export const portfolioCompanyIds = sql<string[]>`array(select ${companies.id} from ${companies}
  where ${companyInPortfolio(users.id, users.companyAccessMode, companies.id)})`;

/** Lê o modo e os clientes autorizados em um snapshot, com cache limitado ao render atual. */
export const getAdminPortfolio = cache(async (adminId: string): Promise<{
  mode: CompanyAccessMode;
  companyIds: string[];
}> => {
  const [row] = await db.select({
    mode: users.companyAccessMode,
    companyIds: portfolioCompanyIds,
  }).from(users).where(eq(users.id, adminId));
  return row ?? { mode: "selected", companyIds: [] };
});

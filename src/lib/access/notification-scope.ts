import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";

import { companyInPortfolio } from "@/lib/access/company-portfolio";
import { teamModuleIds, type TeamModule, teamModuleForPath } from "@/lib/access/team-modules";
import { adminCompanyExclusions, notifications, users } from "@/lib/db/schema";

/** A natureza da mensagem também conta quando o link abre outra área (reunião no funil). */
export function notificationModules(href: string | null | undefined, type: string): TeamModule[] {
  const pathModule = teamModuleForPath(href ?? "");
  const modules = pathModule ? [pathModule] : [];
  if (type.startsWith("meeting.") && pathModule !== "agenda") modules.push("agenda");
  if (type === "plan.low_quota" && pathModule !== "financeiro") modules.push("financeiro");
  return modules;
}

/** Permissões atuais do destinatário no momento da gravação e novamente no envio de e-mail. */
export function eligibleRecipient(href: string | null | undefined, type: string, companyId?: string | null) {
  const linkedCompany = sql<string | null>`crm_notice_company(${href ?? null}::text)`;
  const within = (id: string | SQL) => companyInPortfolio(users.id, users.companyAccessMode, id);
  return or(
    sql`${users.role} <> 'admin'`,
    and(
      ...notificationModules(href, type).map(module =>
        or(isNull(users.allowedModules), sql`${module} = ANY(${users.allowedModules})`)),
      or(eq(users.companyAccessMode, "legacy"), and(
        companyId ? within(companyId) : undefined,
        or(isNull(linkedCompany), within(linkedCompany)),
      )),
    ),
  );
}

/** Notificações legadas sem empresa identificável ficam restritas ao perfil original. */
export function visibleNotification() {
  const segment = sql`split_part(split_part(split_part(${notifications.href}, '?', 1), '#', 1), '/', 3)`;
  const adminLink = sql`${notifications.href} LIKE '/admin/%'`;
  const moduleNames = sql.join(teamModuleIds.map(name => sql`${name}`), sql`,`);
  const current = sql<string | null>`crm_notice_company(${notifications.href})`;
  const maintenanceAccess = or(sql`${notifications.type} <> 'plan.low_quota'`, eq(users.role, "super_admin"), and(
    eq(users.role, "admin"),
    or(isNull(users.allowedModules), sql`${users.allowedModules} @> array['clientes','financeiro']::text[]`),
    companyInPortfolio(users.id, users.companyAccessMode, notifications.companyId),
  ));
  return and(maintenanceAccess, or(
    sql`${users.role} <> 'admin'`,
    and(
      or(isNull(users.allowedModules), and(
        sql`(${adminLink} IS NOT TRUE OR ${segment} NOT IN (${moduleNames}) OR ${segment} = ANY(${users.allowedModules}))`,
        sql`(${notifications.type} NOT LIKE 'meeting.%' OR 'agenda' = ANY(${users.allowedModules}))`,
      )),
      or(eq(users.companyAccessMode, "legacy"), and(
        eq(users.companyAccessMode, "all"),
        sql`NOT EXISTS (SELECT 1 FROM ${adminCompanyExclusions} WHERE ${adminCompanyExclusions.adminId} = ${users.id})`,
      ), and(
        eq(notifications.scopeRecorded, true),
        or(isNull(notifications.companyId), companyInPortfolio(users.id, users.companyAccessMode, notifications.companyId)),
        or(isNull(current), companyInPortfolio(users.id, users.companyAccessMode, current)),
      )),
    ),
  ));
}

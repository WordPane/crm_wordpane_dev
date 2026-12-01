import { and, asc, eq, sql } from "drizzle-orm";

import { companyInPortfolio } from "@/lib/access/company-portfolio";
import { requireTeam, type SessionUser } from "@/lib/access/permissions";
import { hasTeamModule } from "@/lib/access/team-modules";
import { runAutomation } from "@/lib/automations/history";
import { getAutomationSettings } from "@/lib/automations/settings";
import { db, type DB } from "@/lib/db";
import { companies, maintenanceAlertReceipts, maintenancePlans, projectPlans } from "@/lib/db/schema";
import { lowQuotaKinds, lowQuotaLabel } from "@/lib/maintenance/low-quota";
import { queueNotifications } from "@/lib/notifications";
import { activePlanAlertBalance } from "@/lib/queries/maintenance";
import { businessToday } from "@/lib/utils/format";

const owner = sql<string | null>`(select u.id from users u
  where u.status = 'active' and u.deleted_at is null and (
    u.role = 'super_admin' or (
      u.role = 'admin' and (u.allowed_modules is null or u.allowed_modules @> array['clientes', 'financeiro']::text[])
      and ${companyInPortfolio(sql`u.id`, sql`u.company_access_mode`, projectPlans.companyId)}
    )
  ) order by
    case when exists(select 1 from admin_company_assignments a where a.admin_id = u.id and a.company_id = ${projectPlans.companyId}) then 0
      when u.id = ${projectPlans.createdBy} then 1 when u.role = 'super_admin' then 2 else 3 end,
    u.created_at, u.id limit 1)`;

function selectPlans(connection: Pick<DB, "select">) {
  return connection.select({
    projectPlan: projectPlans, plan: maintenancePlans, ownerId: owner,
    companyName: sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
  }).from(projectPlans)
    .innerJoin(maintenancePlans, eq(maintenancePlans.id, projectPlans.planId))
    .innerJoin(companies, eq(companies.id, projectPlans.companyId));
}

type PlanRow = Awaited<ReturnType<typeof selectPlans>>[number];

async function pendingAlerts(row: PlanRow, today: string, threshold: number, connection: DB) {
  if (!row.ownerId) return [];
  const balance = await activePlanAlertBalance(row, today, connection);
  if (!balance) return [];
  return lowQuotaKinds(balance, threshold).map(kind => ({
    planId: balance.projectPlanId, kind, periodStart: balance.periodStart,
    title: `${lowQuotaLabel(kind, balance.available[kind])} · ${balance.plan.name}`,
    companyName: row.companyName, remaining: balance.available[kind],
    href: `/admin/clientes/${balance.companyId}?tab=manutencao#plano-${balance.projectPlanId}`,
  }));
}

export async function listMyLowMaintenanceBalances(user: SessionUser) {
  requireTeam(user);
  if (!hasTeamModule(user, "clientes") || !hasTeamModule(user, "financeiro")) return [];
  const rows = await selectPlans(db).where(and(eq(projectPlans.status, "active"), eq(owner, user.id)))
    .orderBy(asc(companies.razaoSocial), asc(maintenancePlans.name), asc(projectPlans.id));
  const today = businessToday();
  const { maintenanceThreshold } = await getAutomationSettings();
  const all = await Promise.all(rows.map(row => pendingAlerts(row, today, maintenanceThreshold, db)));
  return all.flat().sort((a, b) => a.remaining - b.remaining);
}

export function notifyLowMaintenanceBalances(today = businessToday()) {
  return runAutomation("maintenance-balance", async report => {
    const { maintenanceThreshold } = await getAutomationSettings();
    const plans = await db.select({ id: projectPlans.id }).from(projectPlans).where(eq(projectPlans.status, "active"));
    let notified = 0;
    for (const plan of plans) {
      try {
        const result = await db.transaction(async tx => {
          const [row] = await selectPlans(tx).where(and(eq(projectPlans.id, plan.id), eq(projectPlans.status, "active")))
            .for("update", { of: projectPlans });
          if (!row?.ownerId) return { found: 0, notified: 0, recipients: [] };
          const alerts = await pendingAlerts(row, today, maintenanceThreshold, tx);
          const recipients: string[] = [];
          let notified = 0;
          for (const alert of alerts) {
            const [first] = await tx.insert(maintenanceAlertReceipts).values({
              projectPlanId: plan.id, periodStart: alert.periodStart, kind: alert.kind,
            }).onConflictDoNothing().returning({ id: maintenanceAlertReceipts.projectPlanId });
            if (!first) continue;
            await queueNotifications(tx, [row.ownerId], {
              type: "plan.low_quota", title: alert.title, body: row.companyName,
              href: alert.href, companyId: row.projectPlan.companyId,
            }, ids => recipients.push(...ids));
            notified++;
          }
          return { found: alerts.length, notified, recipients };
        });
        report.found += result.found;
        report.notices.push(...result.recipients.map(userId => ({ userId, channel: "crm" as const, status: "sent" as const })));
        notified += result.notified;
      } catch (error) {
        report.failures++;
        console.error(`Falha ao verificar saldo do plano ${plan.id}:`, error);
      }
    }
    return { notified, failed: report.failures };
  });
}

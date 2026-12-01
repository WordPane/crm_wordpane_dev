import { addDays, format, parseISO } from "date-fns";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { NextResponse } from "next/server";

import { sendReservedPayment } from "@/lib/finance/create-charge";
import { db } from "@/lib/db";
import {
  charges,
  maintenancePlans,
  projectPlans,
} from "@/lib/db/schema";
import { emitInvoiceForNewCharge } from "@/lib/invoices";
import { clientUsersOfCompany, notifyUsers } from "@/lib/notifications";
import { notifyLowMaintenanceBalances } from "@/lib/queries/maintenance-alerts";
import { applyDuePlanRollovers } from "@/lib/queries/maintenance";
import { businessToday, formatCurrency } from "@/lib/utils/format";

/**
 * GET /api/cron/planos-manutencao — aplica o rollover das instâncias avulsas
 * (one_time) com ciclo vencido e gera a cobrança do ciclo que ficou
 * `pending_payment`. 1x ao dia.
 * Protegido pelo header Authorization: Bearer $CRON_SECRET.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const today = businessToday();

  // Rollover primeiro: o faturamento não depende de alguém ler o saldo
  await applyDuePlanRollovers(today);

  const instances = await db
    .select({ projectPlan: projectPlans, plan: maintenancePlans })
    .from(projectPlans)
    .innerJoin(maintenancePlans, eq(projectPlans.planId, maintenancePlans.id))
    .where(
      and(
        eq(projectPlans.billingMode, "one_time"),
        inArray(projectPlans.status, ["pending_payment"]),
        or(
          isNull(projectPlans.lastBilledPeriodStart),
          lt(projectPlans.lastBilledPeriodStart, projectPlans.currentPeriodStart),
        ),
      ),
    )
    .limit(100);

  let billed = 0;
  let failed = 0;
  for (const { projectPlan: instance, plan } of instances) {
    try {
      const periodStart = instance.currentPeriodStart;
      const cycleLabel = format(parseISO(periodStart), "MM/yyyy");
      const description = `Plano de manutenção "${plan.name}" — ciclo ${cycleLabel}`;
      const dueDate = format(addDays(parseISO(today), 3), "yyyy-MM-dd");

      // Reserva o ciclo e a fatura juntos, antes de emitir o pagamento externo.
      const charge = await db.transaction(async (tx) => {
        const [claimed] = await tx.update(projectPlans)
          .set({ lastBilledPeriodStart: periodStart, updatedAt: new Date() })
          .where(and(
            eq(projectPlans.id, instance.id),
            eq(projectPlans.status, "pending_payment"),
            eq(projectPlans.billingMode, "one_time"),
            eq(projectPlans.currentPeriodStart, periodStart),
            or(isNull(projectPlans.lastBilledPeriodStart), lt(projectPlans.lastBilledPeriodStart, periodStart)),
          )).returning({ id: projectPlans.id });
        if (!claimed) return null;
        const [created] = await tx.insert(charges).values({
          companyId: instance.companyId,
          projectPlanId: instance.id,
          description,
          valueCents: plan.valueCents,
          billingType: "undefined",
          dueDate,
          createdBy: null,
        }).returning();
        return created;
      });
      if (!charge) continue;
      await sendReservedPayment(charge, (tx) => tx.update(projectPlans)
        .set({ lastBilledPeriodStart: instance.lastBilledPeriodStart, updatedAt: new Date() })
        .where(and(eq(projectPlans.id, instance.id), eq(projectPlans.lastBilledPeriodStart, periodStart))));
      billed += 1;

      await emitInvoiceForNewCharge(instance.companyId, charge.id);

      const clients = await clientUsersOfCompany(instance.companyId);
      await notifyUsers(clients, {
        type: "plan.renewal_charge",
        title: `Fatura do plano: ciclo ${cycleLabel}`,
        body: `A cobrança de ${formatCurrency(plan.valueCents)} do plano "${plan.name}" foi gerada. Quite para liberar as demandas do ciclo.`,
        href: "/portal/financeiro",
      });

    } catch (error) {
      failed += 1;
      console.error(
        `Falha ao faturar o ciclo do plano ${instance.id}:`,
        error,
      );
    }
  }

  const lowQuota = await notifyLowMaintenanceBalances(today);
  const ok = failed === 0 && lowQuota.failed === 0;
  return NextResponse.json({ ok, billed, failed, checked: instances.length, lowQuota }, { status: ok ? 200 : 502 });
}

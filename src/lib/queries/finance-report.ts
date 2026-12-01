import { addMonths, format, parseISO, startOfMonth } from "date-fns";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";

import { requireSuperAdmin, type SessionUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { SQL_TODAY } from "@/lib/db/business-date";
import {
  charges,
  companies,
  companyServices,
  expenseCategories,
  expenses,
  services,
} from "@/lib/db/schema";

export type ReportMonth = {
  /** yyyy-MM */
  key: string;
  receivedCents: number;
  expenseCents: number;
};

export type FinanceReport = {
  months: ReportMonth[];
  totals: { receivedCents: number; expenseCents: number; resultCents: number };
  receivable: {
    upcomingCents: number;
    upcomingCount: number;
    overdueCents: number;
    overdueCount: number;
    aging: { label: string; cents: number; count: number }[];
  };
  /** Receita recorrente mensal (serviços recorrentes ativos, normalizados por mês). */
  mrrCents: number;
  recurringCount: number;
  /** Despesas lançadas e ainda não pagas (todas as datas). */
  payableCents: number;
  topClients: { companyId: string; name: string; cents: number }[];
  byCategory: { name: string; color: string; cents: number }[];
};

const RECEIVED = ["received", "confirmed"] as const;
const PAID_MONTH = sql<string>`to_char(${charges.paidAt} AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM')`;

/**
 * Relatório financeiro de `months` meses terminando em `endMonth` (yyyy-MM):
 * recebido (por data de pagamento) × despesas (por data), a receber, MRR,
 * maiores clientes e despesas por categoria.
 */
export async function getFinanceReport(
  user: SessionUser,
  endMonth: string,
  months = 12,
): Promise<FinanceReport> {
  requireSuperAdmin(user);
  const end = startOfMonth(parseISO(`${endMonth}-01`));
  const start = addMonths(end, -(months - 1));
  const from = format(start, "yyyy-MM-dd");
  const toExclusive = format(addMonths(end, 1), "yyyy-MM-dd");
  const fromTs = sql`(${from}::date)::timestamp AT TIME ZONE 'America/Sao_Paulo'`;
  const toTs = sql`(${toExclusive}::date)::timestamp AT TIME ZONE 'America/Sao_Paulo'`;
  const receivedInPeriod = and(
    inArray(charges.status, [...RECEIVED]),
    sql`${charges.paidAt} >= ${fromTs}`,
    sql`${charges.paidAt} < ${toTs}`,
  );
  const expensesInPeriod = and(gte(expenses.date, from), lt(expenses.date, toExclusive));

  const [received, spent, open, mrrRows, payable, topClients, byCategory] = await Promise.all([
    db
      .select({
        month: PAID_MONTH,
        cents: sql<number>`coalesce(sum(${charges.valueCents}), 0)::int`,
      })
      .from(charges)
      .where(receivedInPeriod)
      .groupBy(PAID_MONTH),
    db
      .select({
        month: sql<string>`to_char(${expenses.date}, 'YYYY-MM')`,
        cents: sql<number>`coalesce(sum(${expenses.amountCents}), 0)::int`,
      })
      .from(expenses)
      .where(expensesInPeriod)
      .groupBy(sql`to_char(${expenses.date}, 'YYYY-MM')`),
    db
      .select({
        dueDate: charges.dueDate,
        valueCents: charges.valueCents,
        daysLate: sql<number>`(${SQL_TODAY} - ${charges.dueDate})::int`,
      })
      .from(charges)
      .where(inArray(charges.status, ["pending", "overdue"])),
    db
      .select({
        valueCents: companyServices.valueCents,
        cycle: services.cycle,
      })
      .from(companyServices)
      .innerJoin(services, eq(companyServices.serviceId, services.id))
      .where(and(eq(companyServices.status, "active"), eq(services.billing, "recurring"))),
    db
      .select({ cents: sql<number>`coalesce(sum(${expenses.amountCents}), 0)::int` })
      .from(expenses)
      .where(eq(expenses.paid, false)),
    db
      .select({
        companyId: companies.id,
        name: sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
        cents: sql<number>`sum(${charges.valueCents})::int`,
      })
      .from(charges)
      .innerJoin(companies, eq(charges.companyId, companies.id))
      .where(receivedInPeriod)
      .groupBy(companies.id)
      .orderBy(desc(sql`sum(${charges.valueCents})`))
      .limit(8),
    db
      .select({
        name: sql<string>`coalesce(${expenseCategories.name}, 'Sem categoria')`,
        color: sql<string>`coalesce(${expenseCategories.color}, '#94a3b8')`,
        cents: sql<number>`sum(${expenses.amountCents})::int`,
      })
      .from(expenses)
      .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
      .where(expensesInPeriod)
      .groupBy(expenseCategories.name, expenseCategories.color)
      .orderBy(desc(sql`sum(${expenses.amountCents})`)),
  ]);

  const receivedMap = new Map(received.map((r) => [r.month, r.cents]));
  const spentMap = new Map(spent.map((r) => [r.month, r.cents]));
  const monthRows: ReportMonth[] = Array.from({ length: months }, (_, i) => {
    const key = format(addMonths(start, i), "yyyy-MM");
    return {
      key,
      receivedCents: receivedMap.get(key) ?? 0,
      expenseCents: spentMap.get(key) ?? 0,
    };
  });
  const receivedCents = monthRows.reduce((s, m) => s + m.receivedCents, 0);
  const expenseCents = monthRows.reduce((s, m) => s + m.expenseCents, 0);

  const buckets = [
    { label: "1–30 dias", min: 1, max: 30 },
    { label: "31–60 dias", min: 31, max: 60 },
    { label: "61–90 dias", min: 61, max: 90 },
    { label: "Mais de 90 dias", min: 91, max: Infinity },
  ].map((b) => ({ ...b, cents: 0, count: 0 }));
  let upcomingCents = 0;
  let upcomingCount = 0;
  for (const c of open) {
    if (c.daysLate <= 0) {
      upcomingCents += c.valueCents;
      upcomingCount += 1;
      continue;
    }
    const bucket = buckets.find((b) => c.daysLate >= b.min && c.daysLate <= b.max)!;
    bucket.cents += c.valueCents;
    bucket.count += 1;
  }

  const perMonth: Record<string, number> = {
    weekly: 52 / 12,
    monthly: 1,
    quarterly: 1 / 3,
    semiannually: 1 / 6,
    yearly: 1 / 12,
  };
  const mrrCents = Math.round(
    mrrRows.reduce((s, r) => s + r.valueCents * (perMonth[r.cycle] ?? 1), 0),
  );

  return {
    months: monthRows,
    totals: { receivedCents, expenseCents, resultCents: receivedCents - expenseCents },
    receivable: {
      upcomingCents,
      upcomingCount,
      overdueCents: buckets.reduce((s, b) => s + b.cents, 0),
      overdueCount: buckets.reduce((s, b) => s + b.count, 0),
      aging: buckets.map(({ label, cents, count }) => ({ label, cents, count })),
    },
    mrrCents,
    recurringCount: mrrRows.length,
    payableCents: payable[0]?.cents ?? 0,
    topClients,
    byCategory,
  };
}

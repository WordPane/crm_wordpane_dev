import { and, asc, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";

import { requireSuperAdmin, type SessionUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import {
  companies,
  expenseCategories,
  expenses,
  projects,
  type ExpenseCategory,
} from "@/lib/db/schema";

export type ExpenseItem = {
  id: string;
  date: string;
  description: string;
  amountCents: number;
  paid: boolean;
  notes: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  companyId: string | null;
  companyName: string | null;
  projectId: string | null;
  projectName: string | null;
};

export type ExpenseFilters = {
  /** yyyy-MM-dd inclusive. */
  from: string;
  to: string;
  categoryId?: string;
  paid?: boolean;
};

export async function listExpenses(
  user: SessionUser,
  filters: ExpenseFilters,
): Promise<ExpenseItem[]> {
  requireSuperAdmin(user);
  const conditions: SQL[] = [gte(expenses.date, filters.from), lte(expenses.date, filters.to)];
  if (filters.categoryId) conditions.push(eq(expenses.categoryId, filters.categoryId));
  if (filters.paid !== undefined) conditions.push(eq(expenses.paid, filters.paid));

  return db
    .select({
      id: expenses.id,
      date: expenses.date,
      description: expenses.description,
      amountCents: expenses.amountCents,
      paid: expenses.paid,
      notes: expenses.notes,
      categoryId: expenses.categoryId,
      categoryName: expenseCategories.name,
      categoryColor: expenseCategories.color,
      companyId: expenses.companyId,
      companyName: sql<string | null>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
      projectId: expenses.projectId,
      projectName: projects.name,
    })
    .from(expenses)
    .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
    .leftJoin(companies, eq(expenses.companyId, companies.id))
    .leftJoin(projects, eq(expenses.projectId, projects.id))
    .where(and(...conditions))
    .orderBy(desc(expenses.date), desc(expenses.createdAt))
    .limit(1000);
}

export type ExpenseCategoryWithUsage = ExpenseCategory & { expenseCount: number };

export async function listExpenseCategories(): Promise<ExpenseCategoryWithUsage[]> {
  return db
    .select({
      id: expenseCategories.id,
      name: expenseCategories.name,
      color: expenseCategories.color,
      createdAt: expenseCategories.createdAt,
      expenseCount: sql<number>`(select count(*)::int from ${expenses} where ${expenses.categoryId} = ${expenseCategories.id})`,
    })
    .from(expenseCategories)
    .orderBy(asc(expenseCategories.name));
}

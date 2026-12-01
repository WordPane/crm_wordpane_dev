"use server";

import { addMonths, format, parseISO } from "date-fns";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { requireSuperAdmin, requireUser } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { expenseCategories, expenses, projects } from "@/lib/db/schema";
import {
  defaultChargeReminderSettings,
  saveChargeReminderSettings,
} from "@/lib/finance/reminder-settings";
import {
  chargeReminderSettingsSchema,
  expenseCategorySchema,
  expenseFormSchema,
} from "@/lib/validations/expense";
import { parseCurrencyToCents } from "@/lib/validations/quote";
import { actionError, nullIfEmpty, type ActionResult } from "@/server/actions/utils";

function revalidateExpenses() {
  revalidatePath("/admin/financeiro/despesas");
  revalidatePath("/admin/financeiro/relatorios");
}

async function parseExpense(input: unknown) {
  const data = expenseFormSchema.parse(input);
  const amountCents = parseCurrencyToCents(data.amount);
  if (amountCents === null || amountCents <= 0) {
    return { error: "Valor inválido (ex.: 1.500,00)." } as const;
  }
  let companyId = nullIfEmpty(data.companyId);
  const projectId = nullIfEmpty(data.projectId);
  if (projectId) {
    // Projeto define o cliente
    const [project] = await db
      .select({ companyId: projects.companyId })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) return { error: "Projeto não encontrado." } as const;
    companyId = project.companyId;
  }
  return {
    values: {
      date: data.date,
      description: data.description,
      amountCents,
      categoryId: nullIfEmpty(data.categoryId),
      companyId,
      projectId,
      paid: data.paid,
      notes: nullIfEmpty(data.notes),
    },
  } as const;
}

export async function createExpense(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const parsed = await parseExpense(input);
    if ("error" in parsed) return { error: parsed.error! };
    const [row] = await db
      .insert(expenses)
      .values({ ...parsed.values, createdBy: user.id })
      .returning({ id: expenses.id });
    revalidateExpenses();
    return { success: true, id: row.id };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateExpense(id: string, input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const parsed = await parseExpense(input);
    if ("error" in parsed) return { error: parsed.error! };
    await db
      .update(expenses)
      .set({ ...parsed.values, updatedAt: new Date() })
      .where(eq(expenses.id, id));
    revalidateExpenses();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function toggleExpensePaid(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const [row] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
    if (!row) return { error: "Despesa não encontrada." };
    await db
      .update(expenses)
      .set({ paid: !row.paid, updatedAt: new Date() })
      .where(eq(expenses.id, id));
    revalidateExpenses();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

/** Copia a despesa para o mês seguinte (contas fixas), como "a pagar". */
export async function duplicateExpenseNextMonth(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const [row] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
    if (!row) return { error: "Despesa não encontrada." };
    const [copy] = await db
      .insert(expenses)
      .values({
        date: format(addMonths(parseISO(row.date), 1), "yyyy-MM-dd"),
        description: row.description,
        amountCents: row.amountCents,
        categoryId: row.categoryId,
        companyId: row.companyId,
        projectId: row.projectId,
        paid: false,
        notes: row.notes,
        createdBy: user.id,
      })
      .returning({ id: expenses.id });
    revalidateExpenses();
    return { success: true, id: copy.id };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    await db.delete(expenses).where(eq(expenses.id, id));
    revalidateExpenses();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─────────────────────────── Categorias ───────────────────────────

function revalidateCategories() {
  revalidatePath("/admin/configuracoes");
  revalidateExpenses();
}

export async function createExpenseCategory(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = expenseCategorySchema.parse(input);
    const [row] = await db
      .insert(expenseCategories)
      .values(data)
      .onConflictDoNothing({ target: expenseCategories.name })
      .returning({ id: expenseCategories.id });
    if (!row) return { error: "Já existe uma categoria com esse nome." };
    revalidateCategories();
    return { success: true, id: row.id };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateExpenseCategory(id: string, input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = expenseCategorySchema.parse(input);
    await db.update(expenseCategories).set(data).where(eq(expenseCategories.id, id));
    revalidateCategories();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteExpenseCategory(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    await db.delete(expenseCategories).where(eq(expenseCategories.id, id));
    revalidateCategories();
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─────────────────────────── Lembretes de cobrança ───────────────────────────

export async function updateChargeReminderSettings(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    requireSuperAdmin(user);
    const data = chargeReminderSettingsSchema.parse(input);
    await saveChargeReminderSettings({ ...defaultChargeReminderSettings(), ...data });
    revalidatePath("/admin/configuracoes");
    return { success: true };
  } catch (error) {
    return actionError(error);
  }
}

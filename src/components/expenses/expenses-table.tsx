"use client";

import { Copy, MoreHorizontal, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  ExpenseFormDialog,
  type ExpenseOptions,
} from "@/components/expenses/expense-form-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ExpenseItem } from "@/lib/queries/expenses";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, isOverdue } from "@/lib/utils/format";
import type { ExpenseFormValues } from "@/lib/validations/expense";
import {
  deleteExpense,
  duplicateExpenseNextMonth,
  toggleExpensePaid,
} from "@/server/actions/expenses";

function toForm(e: ExpenseItem): ExpenseFormValues {
  return {
    date: e.date,
    description: e.description,
    amount: (e.amountCents / 100).toFixed(2).replace(".", ","),
    categoryId: e.categoryId ?? "",
    companyId: e.companyId ?? "",
    projectId: e.projectId ?? "",
    paid: e.paid,
    notes: e.notes ?? "",
  };
}

/** Lista de despesas com lançamento, edição e ações. */
export function ExpensesTable({
  items,
  options,
  defaultDate,
}: {
  items: ExpenseItem[];
  options: ExpenseOptions;
  /** Data sugerida para novas despesas (yyyy-MM-dd). */
  defaultDate: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<{ id?: string; values: ExpenseFormValues } | null>(null);
  const [deleting, setDeleting] = useState<ExpenseItem | null>(null);

  function run(action: () => Promise<{ success: true } | { error: string }>, ok?: string) {
    startTransition(async () => {
      const result = await action();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      if (ok) toast.success(ok);
      router.refresh();
    });
  }

  const openNew = () =>
    setEditing({
      values: {
        date: defaultDate,
        description: "",
        amount: "",
        categoryId: "",
        companyId: "",
        projectId: "",
        paid: true,
        notes: "",
      },
    });

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button onClick={openNew}>
          <Plus />
          Nova despesa
        </Button>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl bg-card py-16 text-center ring-1 ring-foreground/10">
          <Receipt className="size-12 text-muted-foreground/40" />
          <p className="font-medium">Nenhuma despesa neste período</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Lance os custos da empresa (ferramentas, equipe, impostos) para ver o
            resultado real nos relatórios.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <div className="overflow-x-auto">
            <Table className="min-w-[46rem]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Cliente / projeto</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="w-12 pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((e) => {
                  const late = !e.paid && isOverdue(e.date);
                  return (
                    <TableRow key={e.id}>
                      <TableCell className="pl-4 whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatDate(e.date)}
                      </TableCell>
                      <TableCell className="max-w-72">
                        <button
                          type="button"
                          className="truncate text-left font-medium hover:text-primary"
                          onClick={() => setEditing({ id: e.id, values: toForm(e) })}
                        >
                          {e.description}
                        </button>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {e.categoryName ? (
                          <span className="inline-flex items-center gap-1.5 text-sm">
                            <span
                              className="size-2 rounded-full"
                              style={{ backgroundColor: e.categoryColor ?? undefined }}
                            />
                            {e.categoryName}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {e.projectId ? (
                          <Link href={`/admin/projetos/${e.projectId}`} className="hover:text-foreground">
                            {e.projectName}
                          </Link>
                        ) : e.companyId ? (
                          <Link href={`/admin/clientes/${e.companyId}`} className="hover:text-foreground">
                            {e.companyName}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right font-semibold whitespace-nowrap tabular-nums">
                        {formatCurrency(e.amountCents)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => run(() => toggleExpensePaid(e.id))}
                          title="Clique para alternar"
                          className={cn(
                            "chip hover:opacity-80",
                            e.paid
                              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300"
                              : late
                                ? "border-red-400/30 bg-red-400/10 text-red-700 dark:text-red-300"
                                : "border-amber-400/30 bg-amber-400/10 text-amber-700 dark:text-amber-300",
                          )}
                        >
                          {e.paid ? "Paga" : late ? "Atrasada" : "A pagar"}
                        </button>
                      </TableCell>
                      <TableCell className="pr-4">
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={<Button variant="ghost" size="icon-xs" aria-label="Ações" />}
                          >
                            <MoreHorizontal className="size-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setEditing({ id: e.id, values: toForm(e) })}>
                              <Pencil />
                              Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                run(
                                  () => duplicateExpenseNextMonth(e.id),
                                  "Copiada para o próximo mês (a pagar).",
                                )
                              }
                            >
                              <Copy />
                              Repetir no próximo mês
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(e)}>
                              <Trash2 />
                              Excluir
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {editing && (
        <ExpenseFormDialog
          key={editing.id ?? "new"}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          options={options}
          expenseId={editing.id}
          initial={editing.values}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Excluir despesa"
        description={`Excluir "${deleting?.description}"? Esta ação não pode ser desfeita.`}
        onConfirm={async () => {
          if (!deleting) return null;
          const result = await deleteExpense(deleting.id);
          if ("error" in result) return result.error;
          toast.success("Despesa excluída.");
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}

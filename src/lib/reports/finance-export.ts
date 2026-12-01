import type { FinanceReport } from "@/lib/queries/finance-report";
import { toCsv } from "@/lib/reports/export-csv";

export function monthLabel(key: string) {
  const [year, month] = key.split("-");
  return `${month}/${year}`;
}

type Section = {
  title: string;
  headers: string[];
  /** Uma referência e seus valores financeiros em centavos. */
  rows: [string, ...number[]][];
};

export function financeReportSections(report: FinanceReport): Section[] {
  const { totals, receivable } = report;
  return [
    {
      title: "Movimento mensal",
      headers: ["Mês", "Recebido", "Despesas", "Resultado"],
      rows: [
        ...report.months.map((m): [string, ...number[]] => [
          monthLabel(m.key), m.receivedCents, m.expenseCents, m.receivedCents - m.expenseCents,
        ]),
        ["Total", totals.receivedCents, totals.expenseCents, totals.resultCents],
      ],
    },
    {
      title: "Posição atual",
      headers: ["Indicador", "Valor"],
      rows: [
        [`A vencer (${receivable.upcomingCount})`, receivable.upcomingCents],
        [`Vencidas (${receivable.overdueCount})`, receivable.overdueCents],
        ...receivable.aging.map((b): [string, number] => [`   ${b.label} (${b.count})`, b.cents]),
        ["Despesas a pagar", report.payableCents],
        [`Receita recorrente mensal (${report.recurringCount} serviços)`, report.mrrCents],
      ],
    },
    {
      title: "Maiores clientes no período",
      headers: ["Cliente", "Recebido"],
      rows: report.topClients.map((c) => [c.name, c.cents]),
    },
    {
      title: "Despesas por categoria no período",
      headers: ["Categoria", "Despesas"],
      rows: report.byCategory.map((c) => [c.name, c.cents]),
    },
  ];
}

export function financeReportCsv(report: FinanceReport) {
  const sections = financeReportSections(report);
  return toCsv(sections.flatMap((section) => section.rows.map(([name, value, expenses, result]) => ({
    Grupo: section.title,
    Referência: name,
    "Valor (R$)": value / 100,
    "Despesas (R$)": expenses === undefined ? "" : expenses / 100,
    "Resultado (R$)": result === undefined ? "" : result / 100,
  }))));
}

import { getSessionUser } from "@/lib/access/permissions";
import { renderFinanceReport } from "@/lib/pdf/finance-report";
import { getFinanceReport } from "@/lib/queries/finance-report";
import { financeReportCsv } from "@/lib/reports/finance-export";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  if (user.role !== "super_admin") return new Response(null, { status: 403 });

  const params = new URL(request.url).searchParams;
  const month = params.get("mes") ?? "";
  const format = params.get("formato");
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) || (format !== "csv" && format !== "pdf")) {
    return new Response("Período ou formato inválido.", { status: 400 });
  }

  const report = await getFinanceReport(user, month);
  const body = format === "csv"
    ? "\uFEFF" + financeReportCsv(report)
    : new Uint8Array(await renderFinanceReport(report));
  return new Response(body, {
    headers: {
      "Content-Type": format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="relatorio-financeiro-${month}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { listAutomationRuns } from "@/lib/automations/history";
import { formatDateTime } from "@/lib/utils/format";

const labels: Record<string, string> = {
  "quote-followup": "Retornos de orçamento",
  "billing-preview": "Prévia de horas a faturar",
  "maintenance-balance": "Saldo baixo de manutenção",
};

export function AutomationHistory({ runs }: { runs: Awaited<ReturnType<typeof listAutomationRuns>> }) {
  return <Card>
    <CardHeader><CardTitle>Últimas execuções</CardTitle></CardHeader>
    <CardContent>
      {runs.length === 0 ? <p className="text-sm text-muted-foreground">O histórico aparecerá após a próxima execução de cada rotina.</p> :
        <ul className="divide-y">
          {runs.map(run => {
            const sent = run.notices.filter(notice => notice.status === "sent").length;
            return <li key={run.id} className="space-y-1 py-3">
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                <strong className="text-sm">{labels[run.kind] ?? run.kind}</strong>
                <time className="text-xs text-muted-foreground" dateTime={run.startedAt.toISOString()}>{formatDateTime(run.startedAt)}</time>
              </div>
              <p className="text-xs text-muted-foreground">
                {run.found} {run.kind === "quote-followup" ? "retornos previstos ou vencidos" : "pendências ou destinatários elegíveis"} · {sent} avisos registrados
                {run.failures > 0 && <span className="font-medium text-destructive"> · {run.failures} falha(s)</span>}
              </p>
              {run.notices.length > 0 && <details className="text-xs">
                <summary className="w-fit cursor-pointer font-medium text-primary">Ver destinatários</summary>
                <ul className="space-y-1 pt-1">
                  {run.notices.map((notice, index) => <li key={index} className="wrap-anywhere">
                    {notice.name} · {notice.channel === "crm" ? "Sino do CRM" : notice.status === "sent" ? "Aceito pelo SMTP" : "Falha de e-mail"}
                  </li>)}
                </ul>
              </details>}
            </li>;
          })}
        </ul>}
    </CardContent>
  </Card>;
}

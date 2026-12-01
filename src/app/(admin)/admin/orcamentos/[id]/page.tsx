import { RelatedRecordLink } from "@/components/related-record-link";
import { hasTeamModule } from "@/lib/access/team-modules";
import { assertModulePage } from "@/lib/access/module-guard";
import type { Metadata } from "next";
import { ArrowLeft, Download, Eye, FolderKanban, Paperclip, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ChargeStatusChip, QuoteStatusChip } from "@/components/chips";
import { ChargeFromQuoteButton } from "@/components/finance/charge-from-quote-button";
import {
  ApproveRequestButton,
  CopyPublicLinkButton,
  CreateProjectButton,
  DeleteQuoteButton,
  DuplicateQuoteButton,
  SendQuoteButton,
} from "@/components/quotes/quote-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  assertCompanyAccess,
  requireUser,
} from "@/lib/access/permissions";
import { QuoteFollowupForm } from "@/components/quotes/quote-followup-form";
import { getQuoteFollowup } from "@/lib/queries/quote-followups";
import { getQuoteById } from "@/lib/queries/quotes";
import { getChargeByQuoteId } from "@/lib/queries/finance";
import {
  businessToday, daysUntilDate,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatFileSize,
  formatPercentBps,
  formatQuoteNumber,
} from "@/lib/utils/format";
import { quoteStatusLabels } from "@/lib/validations/quote";

export const metadata: Metadata = { title: "Orçamento" };

function formatQuantity(quantity: string): string {
  return Number(quantity).toLocaleString("pt-BR");
}

export default async function QuoteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  assertModulePage(user, "orcamentos");

  const { id } = await params;
  const detail = await getQuoteById(user, id);
  if (!detail) notFound();
  await assertCompanyAccess(user, detail.quote.companyId);

  const { quote, items, company, creator, responder, project, origin, serviceName, attachments } = detail;
  const canFinance = hasTeamModule(user, "financeiro");
  const canProjects = hasTeamModule(user, "projetos");
  const charge =
    canFinance && quote.status === "approved" ? await getChargeByQuoteId(quote.id) : null;
  const followup = ["sent", "approved", "rejected"].includes(quote.status)
    ? await getQuoteFollowup(user, quote.id, quote.companyId) : null;
  const number = formatQuoteNumber(quote.number);
  const subtotalCents = quote.totalCents + quote.discountCents;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-2">
        <Link
          href="/admin/orcamentos"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para orçamentos
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title">
            {number} · {quote.title}
          </h1>
          {quote.version > 1 && (
            <span className="chip border-border bg-muted text-muted-foreground">
              v{quote.version}
            </span>
          )}
          <QuoteStatusChip status={quote.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {company.name} · criado em {formatDate(quote.createdAt)}
          {creator ? ` por ${creator.name}` : ""}
          {quote.sentAt ? ` · enviado em ${formatDate(quote.sentAt)}` : ""}
          {origin && (
            <>
              {" · duplicado de "}
              <Link
                href={`/admin/orcamentos/${origin.id}`}
                className="font-medium text-primary hover:underline"
              >
                {formatQuoteNumber(origin.number)}
              </Link>
            </>
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {quote.status === "requested" && (
          <ApproveRequestButton quoteId={quote.id} quoteNumber={number} />
        )}
        {(quote.status === "draft" || quote.status === "requested") && (
          <>
            <SendQuoteButton quoteId={quote.id} quoteNumber={number} />
            <Button
              variant="outline"
              render={<Link href={`/admin/orcamentos/${quote.id}/editar`} />}
            >
              <Pencil />
              Editar
            </Button>
            <DeleteQuoteButton
              quoteId={quote.id}
              quoteNumber={number}
              status={quote.status}
            />
          </>
        )}
        {quote.status !== "draft" &&
          quote.status !== "requested" &&
          user.role === "super_admin" && (
            <DeleteQuoteButton
              quoteId={quote.id}
              quoteNumber={number}
              status={quote.status}
            />
          )}
        {canProjects && quote.status === "approved" && !project && (
          <CreateProjectButton quoteId={quote.id} />
        )}
        {canFinance && quote.status === "approved" && !charge && (
          <ChargeFromQuoteButton quoteId={quote.id} />
        )}
        {canProjects && project && (
          <Button
            variant="outline"
            render={<Link href={`/admin/projetos/${project.id}`} />}
          >
            <FolderKanban />
            Ver projeto: {project.name}
          </Button>
        )}
        <Button
          variant="outline"
          render={
            <a
              href={`/api/quotes/${quote.id}/pdf`}
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          <Eye />
          Ver PDF
        </Button>
        <Button
          variant="outline"
          render={
            <a href={`/api/quotes/${quote.id}/pdf?download=1`} download />
          }
        >
          <Download />
          Baixar PDF
        </Button>
        <DuplicateQuoteButton quoteId={quote.id} />
        {quote.status !== "draft" && quote.status !== "requested" && (
          <CopyPublicLinkButton publicToken={quote.publicToken} />
        )}
      </div>

      {followup && (quote.status === "sent" || followup.history.length > 0) && <Card id="retorno" className="scroll-mt-5">
        <CardHeader><CardTitle>Retorno comercial</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          {quote.status === "sent" ? <>
            <p>{followup.ownerName ?? "Equipe comercial"} · Retorno em <strong>{formatDate(followup.dueDate)}</strong></p>
            {quote.validUntil && daysUntilDate(quote.validUntil) <= 1 && <p className="font-medium text-warning-foreground">
              {daysUntilDate(quote.validUntil) < 0 ? "Validade encerrada" : "Fim da validade"} em {formatDate(quote.validUntil)}
            </p>}
            {(user.role === "super_admin" || followup.ownerId === user.id) &&
              <QuoteFollowupForm key={followup.history[0]?.id ?? quote.id} quoteId={quote.id} previousId={followup.history[0]?.id ?? null}
                today={businessToday()} dueDate={followup.dueDate} />}
          </> : <p>Acompanhamento encerrado após a resposta ao orçamento.</p>}
          {followup.history.length > 0 && <ul aria-label="Histórico de retornos" className="divide-y border-t">
            {followup.history.map(entry => <li key={entry.id} className="space-y-1 py-2">
              <p>{entry.actor ?? "Equipe"} · {formatDateTime(entry.at)}</p>
              {entry.note && <p className="whitespace-pre-wrap wrap-anywhere">{entry.note}</p>}
              <p className="text-xs text-muted-foreground">Retorno combinado para {formatDate(entry.dueDate)}</p>
            </li>)}
          </ul>}
        </CardContent>
      </Card>}

      {(serviceName || quote.description) && (
        <Card>
          <CardHeader>
            <CardTitle>Solicitação do cliente</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {serviceName && (
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Tipo de serviço</span>
                <span className="font-medium">{serviceName}</span>
              </div>
            )}
            {quote.desiredDeadline && (
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Prazo desejado</span>
                <span className="font-medium">
                  {formatDate(quote.desiredDeadline)}
                </span>
              </div>
            )}
            {quote.description && (
              <div className="space-y-1">
                <p className="text-muted-foreground">Descrição</p>
                <p className="whitespace-pre-wrap rounded-lg bg-muted/40 px-3 py-2">
                  {quote.description}
                </p>
              </div>
            )}
            {attachments.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-muted-foreground">Anexos</p>
                <ul className="space-y-1.5">
                  {attachments.map((file) => (
                    <li key={file.id}>
                      <a
                        href={`/api/files/${file.id}`}
                        className="inline-flex max-w-full items-center gap-2 text-primary transition-colors hover:underline"
                      >
                        <Paperclip className="size-3.5 shrink-0" />
                        <span className="truncate">{file.fileName}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {formatFileSize(file.fileSize)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {quote.scope && (
        <Card>
          <CardHeader>
            <CardTitle>Escopo / O que será desenvolvido</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">
              {quote.scope}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Itens do orçamento</CardTitle>
        </CardHeader>
        <Table responsive>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Descrição</TableHead>
              <TableHead className="text-right">Qtd.</TableHead>
              <TableHead className="text-right">Valor unit.</TableHead>
              <TableHead className="pr-4 text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="pl-4">{item.description}</TableCell>
                <TableCell label="Quantidade" className="text-right">
                  {formatQuantity(item.quantity)}
                </TableCell>
                <TableCell label="Valor unitário" className="text-right">
                  {formatCurrency(item.unitPriceCents)}
                </TableCell>
                <TableCell label="Total" className="pr-4 text-right font-medium">
                  {formatCurrency(item.totalCents)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <CardContent className="space-y-1 border-t border-border pt-4 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span>{formatCurrency(subtotalCents)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>
              Desconto
              {quote.discountType === "percent" &&
                quote.discountPercentBps > 0 &&
                ` (${formatPercentBps(quote.discountPercentBps)})`}
            </span>
            <span>− {formatCurrency(quote.discountCents)}</span>
          </div>
          <div className="flex justify-between text-base font-bold">
            <span>Total</span>
            <span>{formatCurrency(quote.totalCents)}</span>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Detalhes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Empresa</span>
              <RelatedRecordLink enabled={hasTeamModule(user, "clientes")}
                href={`/admin/clientes/${company.id}`}
                className="font-medium text-primary hover:underline"
              >
                {company.name}
              </RelatedRecordLink>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Validade</span>
              <span>{formatDate(quote.validUntil)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Status</span>
              <span>{quoteStatusLabels[quote.status]}</span>
            </div>
          </CardContent>
        </Card>

        {(quote.status === "approved" || quote.status === "rejected") && (
          <Card>
            <CardHeader>
              <CardTitle>Resposta do cliente</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Respondido por</span>
                <span>
                  {responder?.name ??
                    (quote.respondedName
                      ? `${quote.respondedName} (via link público)`
                      : "—")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Em</span>
                <span>{formatDateTime(quote.respondedAt)}</span>
              </div>
              {quote.responseNote && (
                <p className="rounded-lg bg-muted/40 px-3 py-2 text-muted-foreground">
                  “{quote.responseNote}”
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {charge && (
          <Card>
            <CardHeader>
              <CardTitle>Cobrança</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Status</span>
                <ChargeStatusChip status={charge.status} />
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Valor</span>
                <span className="font-medium">
                  {formatCurrency(charge.valueCents)}
                </span>
              </div>
              <Link
                href="/admin/financeiro"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Ver no financeiro
              </Link>
            </CardContent>
          </Card>
        )}
      </div>

      {quote.notes && (
        <Card>
          <CardHeader>
            <CardTitle>Observações</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">
              {quote.notes}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

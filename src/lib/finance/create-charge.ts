import { and, eq, isNull } from "drizzle-orm";

import { logActivity } from "@/lib/activities";
import { AsaasError, createPayment, ensureCustomer } from "@/lib/asaas/client";
import { db, type DB } from "@/lib/db";
import { charges, type Charge } from "@/lib/db/schema";
import { emitInvoiceForNewCharge } from "@/lib/invoices";
import { notifyChargeCreated } from "@/lib/notifications";
import { formatCurrency } from "@/lib/utils/format";

export type NewChargeInput = {
  companyId: string;
  description: string;
  valueCents: number;
  billingType: Charge["billingType"];
  dueDate: string;
  createdBy: string;
};

/**
 * Cria a cobrança avulsa: registro local + payment no Asaas + NF (quando a
 * empresa emite junto) + atividade + notificação ao cliente. Se o Asaas
 * recusar, o registro local é removido e o erro é relançado.
 */
export async function createAsaasCharge(input: NewChargeInput): Promise<string> {
  const [charge] = await db.insert(charges).values(input).returning();
  return submitReservedCharge(charge);
}

/** Envia ao Asaas uma reserva local que já pode receber webhooks. */
export async function sendReservedPayment(
  charge: Charge,
  releaseReservation?: (connection: Pick<DB, "update">) => Promise<unknown>,
) {
  let submitted = false;
  try {
    const customerId = await ensureCustomer(charge.companyId);
    submitted = true;
    const payment = await createPayment({
      customerId,
      billingType: charge.billingType,
      valueCents: charge.valueCents,
      dueDate: charge.dueDate,
      description: charge.description,
      externalReference: charge.id,
    });
    if (!payment?.id) throw new Error("Resposta de cobrança incompleta.");
    await db.update(charges).set({
      asaasPaymentId: payment.id,
      invoiceUrl: payment.invoiceUrl ?? null,
      bankSlipUrl: payment.bankSlipUrl ?? null,
    }).where(eq(charges.id, charge.id));
  } catch (error) {
    if (!submitted || (error instanceof AsaasError && error.definitive)) {
      // A FK libera também as horas reservadas quando o pagamento é recusado.
      await db.transaction(async (tx) => {
        const removed = await tx.delete(charges)
          .where(and(eq(charges.id, charge.id), isNull(charges.asaasPaymentId)))
          .returning({ id: charges.id });
        if (removed.length && releaseReservation) await releaseReservation(tx);
      });
      throw error;
    }
    // Um timeout ou erro de gravação pode ocorrer após o Asaas aceitar o pagamento.
    // Preserva a referência para o webhook e impede uma segunda cobrança das horas/orçamento.
    console.error(`Confirmação pendente da cobrança ${charge.id}:`, error);
    throw new AsaasError("A confirmação do Asaas está pendente. Confira a cobrança no financeiro antes de repetir.");
  }
}

export async function submitReservedCharge(charge: Charge, quoteNumber?: string): Promise<string> {
  await sendReservedPayment(charge);

  // Avisos e NF podem falhar após a emissão. O CRM já pode confirmar a cobrança.
  const afterCreation = await Promise.allSettled([
    emitInvoiceForNewCharge(charge.companyId, charge.id),
    logActivity({
      actorId: charge.createdBy,
      companyId: charge.companyId,
      entityType: "charge",
      entityId: charge.id,
      action: "charge.created",
      metadata: {
        description: charge.description,
        value: formatCurrency(charge.valueCents),
        ...(quoteNumber ? { quote: quoteNumber } : {}),
      },
    }),
    notifyChargeCreated(charge.id),
  ]);
  for (const result of afterCreation) {
    if (result.status === "rejected") console.error(`Falha pós-emissão da cobrança ${charge.id}:`, result.reason);
  }
  return charge.id;
}

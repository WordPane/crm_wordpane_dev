import { eq } from "drizzle-orm";

import { logActivity } from "@/lib/activities";
import { createPayment, ensureCustomer } from "@/lib/asaas/client";
import { db } from "@/lib/db";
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
  // Insere primeiro para usar o id como externalReference (conciliação)
  const [charge] = await db
    .insert(charges)
    .values({
      companyId: input.companyId,
      description: input.description,
      valueCents: input.valueCents,
      billingType: input.billingType,
      dueDate: input.dueDate,
      createdBy: input.createdBy,
    })
    .returning({ id: charges.id });

  try {
    const customerId = await ensureCustomer(input.companyId);
    const payment = await createPayment({
      customerId,
      billingType: input.billingType,
      valueCents: input.valueCents,
      dueDate: input.dueDate,
      description: input.description,
      externalReference: charge.id,
    });
    await db
      .update(charges)
      .set({
        asaasPaymentId: payment.id,
        invoiceUrl: payment.invoiceUrl ?? null,
        bankSlipUrl: payment.bankSlipUrl ?? null,
      })
      .where(eq(charges.id, charge.id));
  } catch (error) {
    // Falhou no Asaas → remove o registro local para não ficar cobrança fantasma
    await db.delete(charges).where(eq(charges.id, charge.id));
    throw error;
  }

  // Empresa configurada para emitir a NF junto com a cobrança
  await emitInvoiceForNewCharge(input.companyId, charge.id);

  await logActivity({
    actorId: input.createdBy,
    companyId: input.companyId,
    entityType: "charge",
    entityId: charge.id,
    action: "charge.created",
    metadata: {
      description: input.description,
      value: formatCurrency(input.valueCents),
    },
  });
  await notifyChargeCreated(charge.id);

  return charge.id;
}

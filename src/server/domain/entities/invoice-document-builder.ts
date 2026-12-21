import type { InvoiceDocumentSnapshot } from './invoice-document.entity.js';
import type { InvoiceEntity } from './invoice.entity.js';

/** 請求データから帳票スナップショットを生成する。帳票側で税・手数料を再計算しない。 */
export function buildInvoiceDocumentSnapshot(
  invoice: InvoiceEntity,
  options: { orderNos?: string[]; note?: string | null } = {},
): InvoiceDocumentSnapshot {
  const lines = invoice.lines.map((line) => {
    const quantity = line.quantity ?? 0;
    return {
      productName: line.productName ?? '（明細）',
      quantity,
      unitPrice: quantity > 0 ? line.amount / quantity : 0,
      amount: line.amount,
      currency: line.currency,
    };
  });
  const subtotal = lines.reduce((total, line) => total + line.amount, 0);
  const total = invoice.amount;
  const tax = Math.max(total - subtotal, 0);
  return {
    invoiceNo: invoice.invoiceNo,
    invoiceDate: invoice.invoiceDate,
    dueDate: invoice.dueDate,
    addresseeName:
      invoice.invoiceAddresseeName ?? invoice.billingAccountName ?? invoice.customerName ?? '',
    addresseePostalCode: invoice.invoiceAddresseePostalCode ?? null,
    addresseeAddress: invoice.invoiceAddresseeAddress ?? null,
    addresseeEmail: invoice.invoiceAddresseeEmail ?? null,
    paymentTerms: invoice.invoiceAddresseePaymentTerms ?? null,
    billingMonth: invoice.billingMonth,
    orderNos: options.orderNos ?? [],
    lines,
    subtotal,
    shippingAndDiscount: 0,
    tax,
    total,
    currency: invoice.currency,
    note: options.note ?? null,
    issuerNote: null,
  };
}

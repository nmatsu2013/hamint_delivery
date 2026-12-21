import { describe, expect, it } from 'vitest';
import { buildInvoiceDocumentSnapshot } from '../../src/server/domain/entities/invoice-document-builder';
import type { InvoiceEntity } from '../../src/server/domain/entities/invoice.entity';

function makeInvoice(overrides: Partial<InvoiceEntity> = {}): InvoiceEntity {
  return {
    id: 'invoice-1',
    invoiceNo: 'inv261215-01',
    customerId: 'customer-1',
    customerName: '請求先名',
    billingAccountName: '請求先名',
    invoiceAddresseeName: '株式会社テスト 御中',
    invoiceAddresseeAddress: '東京都千代田区1-1',
    invoiceAddresseePostalCode: '100-0001',
    invoiceAddresseeEmail: 'billing@example.com',
    invoiceAddresseePaymentTerms: '月末締め翌月末払い',
    invoiceDate: '2026-12-15',
    dueDate: '2026-12-29',
    invoiceType: 'per_order',
    billingMonth: null,
    closingDate: null,
    sentDate: null,
    sendMethod: null,
    paymentNotifiedDate: null,
    documentUrl: null,
    paymentAlertDate: null,
    amount: 1100,
    currency: 'JPY',
    status: '請求済',
    paymentStatus: 'unpaid',
    paymentStatusLabel: '未入金',
    isActive: true,
    lines: [
      {
        id: 'line-1',
        invoiceId: 'invoice-1',
        salesOrderLineId: 'sol-1',
        shipmentLineId: null,
        amount: 1000,
        currency: 'JPY',
        productName: 'Fiora thread',
        quantity: 2,
        isActive: true,
      },
    ],
    payments: [],
    paidAmount: 0,
    unpaidAmount: 1100,
    salesOrderIds: ['order-1'],
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

describe('buildInvoiceDocumentSnapshot', () => {
  it('作成時点の宛名・明細・税・合計をスナップショットに保存する', () => {
    const snapshot = buildInvoiceDocumentSnapshot(makeInvoice(), { orderNos: ['so261215-000001'] });
    expect(snapshot.addresseeName).toBe('株式会社テスト 御中');
    expect(snapshot.addresseeAddress).toBe('東京都千代田区1-1');
    expect(snapshot.orderNos).toEqual(['so261215-000001']);
    expect(snapshot.lines).toEqual([
      { productName: 'Fiora thread', quantity: 2, unitPrice: 500, amount: 1000, currency: 'JPY' },
    ]);
    expect(snapshot.subtotal).toBe(1000);
    expect(snapshot.tax).toBe(100);
    expect(snapshot.total).toBe(1100);
  });

  it('マスタ名が変わってもスナップショットの宛名は作成時の値のまま', () => {
    const invoice = makeInvoice({ customerName: '変更後の院名', billingAccountName: '変更後の請求先' });
    const snapshot = buildInvoiceDocumentSnapshot(invoice);
    expect(snapshot.addresseeName).toBe('株式会社テスト 御中');
  });
});

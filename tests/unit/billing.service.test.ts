import { describe, expect, it, vi } from 'vitest';
import { BillingService } from '../../src/server/service/billing.service';
import { completeOrderIfPaidAndDelivered } from '../../src/server/service/service-support';
import type { Actor } from '../../src/server/domain/entities/actor.entity';
import type { CustomerEntity } from '../../src/server/domain/entities/customer.entity';
import type { InvoiceEntity, InvoiceLineEntity } from '../../src/server/domain/entities/invoice.entity';
import type { SalesOrderEntity, SalesOrderLineEntity } from '../../src/server/domain/entities/sales-order.entity';
import type { RepositoryContext } from '../../src/server/domain/repositories/unit-of-work.interface';

const actor: Actor = { id: 'actor-1', userId: 'hamint_user', role:'admin' };

function makeCustomer(billingCycle: 'per_order' | 'monthly'): CustomerEntity {
  return {
    id: 'cust-1',
    customerCode: 'C001',
    clinicName: 'テストクリニック',
    clinicNameKana: null,
    postalCode: '100-0001',
    address: '東京都',
    tel: null,
    fax: null,
    email: null,
    closingDay: billingCycle === 'monthly' ? 20 : null,
    paymentTerms: null,
    licenseInfo: null,
    note: null,
    customerSymbol: null,
    region: null,
    transferName: null,
    billingCycle,
    isActive: true,
  };
}

function makeOrder(lines: SalesOrderLineEntity[]): SalesOrderEntity {
  return {
    id: 'order-1',
    orderNo: 'so261127-01',
    orderDate: '2026-11-27',
    customerId: 'cust-1',
    shipToId: 'ship-to-1',
    requestedDate: null,
    status: '受付',
    totalAmount: 1000,
    currency: 'JPY',
    note: null,
    salesRep: null,
    orderChannel: null,
    dealType: null,
    billingNote: null,
    isActive: true,
    lines,
    createdAt: '',
    updatedAt: '',
  };
}

function makeOrderLine(id: string, lineStatus: SalesOrderLineEntity['lineStatus']): SalesOrderLineEntity {
  return {
    id,
    salesOrderId: 'order-1',
    productId: 'prod-1',
    productName: 'Thread',
    quantity: 2,
    unitPrice: 500,
    orderUnit: null,
    pieceQty: null,
    productNote: null,
    stockCheckStatus: null,
    currency: 'JPY',
    lineStatus,
    shippedQuantity: 0,
    isActive: true,
  };
}

describe('BillingService', () => {
  it('前請求：受付状態の明細でも請求でき、取消明細は含まない', async () => {
    let savedInvoice: InvoiceEntity | null = null;
    let savedLines: InvoiceLineEntity[] = [];
    const order = makeOrder([
      makeOrderLine('line-1', '受付'),
      makeOrderLine('line-2', '取消'),
    ]);
    const repos = {
      salesOrders: { findById: vi.fn().mockResolvedValue(order) },
      customers: { findById: vi.fn().mockResolvedValue(makeCustomer('per_order')) },
      invoices: {
        findBySalesOrderId: vi.fn().mockResolvedValue([]),
        generateInvoiceNo: vi.fn().mockResolvedValue('inv261127-01'),
        save: vi.fn(async (inv: InvoiceEntity, lines: InvoiceLineEntity[]) => {
          savedInvoice = inv;
          savedLines = lines;
        }),
        findById: vi.fn(async () => savedInvoice),
      },
    } as unknown as RepositoryContext;

    const service = new BillingService({ repos, run: async (work) => work(repos) });
    const result = await service.createInvoice({ salesOrderId: 'order-1', invoiceDate: '2026-11-27' }, actor);

    expect(savedLines).toHaveLength(1);
    expect(savedLines[0]?.salesOrderLineId).toBe('line-1');
    expect(result.dueDate).toBeNull();
    expect(result.amount).toBe(1100);
  });

  it('月締め顧客は前請求（createInvoice）でエラーになる', async () => {
    const order = makeOrder([makeOrderLine('line-1', '受付')]);
    const repos = {
      salesOrders: { findById: vi.fn().mockResolvedValue(order) },
      customers: { findById: vi.fn().mockResolvedValue(makeCustomer('monthly')) },
    } as unknown as RepositoryContext;

    const service = new BillingService({ repos, run: async (work) => work(repos) });
    await expect(service.createInvoice({ salesOrderId: 'order-1' }, actor)).rejects.toThrow(
      '月締めの顧客は月締め請求で作成してください',
    );
  });

  it('送付日を設定すると未設定の支払期限が +14 日になる', async () => {
    const invoice: InvoiceEntity = {
      id: 'inv-1',
      invoiceNo: 'inv261127-01',
      customerId: 'cust-1',
      invoiceDate: '2026-11-27',
      dueDate: null,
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
      lines: [],
      payments: [],
      paidAmount: 0,
      unpaidAmount: 1100,
      salesOrderIds: ['order-1'],
      createdAt: '',
      updatedAt: '',
    };
    const updateSending = vi.fn().mockResolvedValue(undefined);
    const repos = {
      invoices: {
        findById: vi.fn().mockResolvedValue(invoice),
        updateSending,
      },
      options: { exists: vi.fn().mockResolvedValue(true) },
    } as unknown as RepositoryContext;

    const service = new BillingService({ repos, run: async (work) => work(repos) });
    await service.updateSending('inv-1', { sentDate: '2026-11-27', sendMethod: 'mail' }, actor);
    expect(updateSending).toHaveBeenCalledWith(
      'inv-1',
      expect.objectContaining({
        sentDate: '2026-11-27',
        sendMethod: 'mail',
        dueDate: '2026-12-11',
      }),
      actor.id,
    );
  });

  it('入金済みでも未配達なら受注は完了にならず、配達済みなら完了になる', async () => {
    const invoice: InvoiceEntity = {
      id: 'inv-1',
      invoiceNo: 'inv261127-01',
      customerId: 'cust-1',
      invoiceDate: '2026-11-27',
      dueDate: null,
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
      lines: [],
      payments: [],
      paidAmount: 0,
      unpaidAmount: 1100,
      salesOrderIds: ['order-1'],
      createdAt: '',
      updatedAt: '',
    };

    const updateStatus = vi.fn().mockResolvedValue(undefined);
    const updateLineStatus = vi.fn().mockResolvedValue(undefined);
    let currentLineStatus: SalesOrderLineEntity['lineStatus'] = '受付';
    let currentInvoiceStatus: InvoiceEntity['status'] = '請求済';

    const repos = {
      invoices: {
        findById: vi.fn(async () => ({ ...invoice, status: currentInvoiceStatus })),
        findBySalesOrderId: vi.fn(async () => [{ ...invoice, status: currentInvoiceStatus }]),
        savePayment: vi.fn().mockResolvedValue(undefined),
        getTotalPaidAmount: vi.fn().mockResolvedValue(1100),
        updateStatus: vi.fn(async (_id, status) => {
          currentInvoiceStatus = status;
        }),
        updatePaymentStatus: vi.fn().mockResolvedValue(undefined),
        savePaymentStatusHistory: vi.fn().mockResolvedValue(undefined),
        findOrderIdsByInvoiceId: vi.fn().mockResolvedValue(['order-1']),
      },
      salesOrders: {
        findLinesByOrderId: vi.fn(async () => [makeOrderLine('line-1', currentLineStatus)]),
        updateLineStatus,
        updateStatus,
      },
    } as unknown as RepositoryContext;

    const service = new BillingService({ repos, run: async (work) => work(repos) });

    // 1. 未配達で全額入金 → 受注は完了にならない
    const res1 = await service.recordPayment(
      { invoiceId: 'inv-1', paidAmount: 1100, paidDate: '2026-11-27' },
      actor,
    );
    expect(res1.completedSalesOrderIds).toEqual([]);
    expect(updateStatus).not.toHaveBeenCalled();

    // 2. 配達後に入金済みの受注の完了チェックを呼ぶ（入金→配達の順）→ 完了になる
    currentLineStatus = '出荷済';
    const completed = await completeOrderIfPaidAndDelivered(repos, 'order-1', actor.id);
    expect(completed).toBe(true);
    expect(updateStatus).toHaveBeenCalledWith('order-1', '完了', actor.id);

    // 3. 配達済み・入金済みの順（最初から出荷済で入金）→ 完了になる
    updateStatus.mockClear();
    currentInvoiceStatus = '請求済';
    const res3 = await service.recordPayment(
      { invoiceId: 'inv-1', paidAmount: 1100, paidDate: '2026-11-27' },
      actor,
    );
    expect(res3.completedSalesOrderIds).toEqual(['order-1']);
  });
});

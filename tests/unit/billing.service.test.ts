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
    expect(result.dueDate).toBe('2026-12-11');
    expect(result.amount).toBe(1100);
  });

  it('請求通貨JPYを指定すると有効な為替レートで明細と税込額を換算する', async () => {
    let savedInvoice: InvoiceEntity | null = null;
    let savedLines: InvoiceLineEntity[] = [];
    const order = makeOrder([makeOrderLine('line-1', '受付')]);
    order.currency = 'USD';
    order.lines[0].currency = 'USD';
    const repos = {
      salesOrders: { findById: vi.fn().mockResolvedValue(order) },
      customers: { findById: vi.fn().mockResolvedValue(makeCustomer('per_order')) },
      exchangeRates: { findRate: vi.fn().mockResolvedValue(150) },
      invoices: {
        findBySalesOrderId: vi.fn().mockResolvedValue([]),
        generateInvoiceNo: vi.fn().mockResolvedValue('inv261127-02'),
        save: vi.fn(async (inv: InvoiceEntity, lines: InvoiceLineEntity[]) => {
          savedInvoice = inv;
          savedLines = lines;
        }),
        findById: vi.fn(async () => savedInvoice),
      },
    } as unknown as RepositoryContext;

    const service = new BillingService({ repos, run: async (work) => work(repos) });
    const result = await service.createInvoice({
      salesOrderId: 'order-1',
      invoiceDate: '2026-11-27',
      currency: 'JPY',
    }, actor);

    expect(repos.exchangeRates?.findRate).toHaveBeenCalledWith('USD', 'JPY', '2026-11-27');
    expect(savedLines[0]).toMatchObject({
      sourceAmount: 1000,
      sourceCurrency: 'USD',
      exchangeRate: 150,
      amount: 150000,
      currency: 'JPY',
    });
    expect(result.amount).toBe(165000);
    expect(result.currency).toBe('JPY');
  });

  it('請求作成前に選択通貨で税抜・税・税込合計をプレビューできる', async () => {
    const order = makeOrder([makeOrderLine('line-1', '受付')]);
    order.currency = 'KRW';
    order.lines[0].currency = 'KRW';
    const repos = {
      salesOrders: { findById: vi.fn().mockResolvedValue(order) },
      exchangeRates: { findRate: vi.fn().mockResolvedValue(0.11) },
    } as unknown as RepositoryContext;
    const service = new BillingService({ repos, run: async (work) => work(repos) });

    await expect(service.previewInvoice({
      salesOrderId: order.id,
      invoiceDate: '2026-11-27',
      currency: 'JPY',
    })).resolves.toMatchObject({ subtotal: 110, tax: 11, total: 121, currency: 'JPY' });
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

  it('送付日から支払期限を算出し、入金通知日とアラート日を保存する', async () => {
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
    await service.updateSending('inv-1', {
      sentDate: '2026-11-27',
      sendMethod: 'mail',
      paymentNotifiedDate: '2026-12-02',
      paymentAlertDate: '2026-12-05',
    }, actor);
    expect(updateSending).toHaveBeenCalledWith(
      'inv-1',
      expect.objectContaining({
        sentDate: '2026-11-27',
        sendMethod: 'mail',
        dueDate: '2026-12-11',
        paymentNotifiedDate: '2026-12-02',
        paymentAlertDate: '2026-12-05',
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

  it('配送・入金済みでも輸入確認と通関が終わるまでは受注を完了しない', async () => {
    const updateLineStatus = vi.fn().mockResolvedValue(undefined);
    const updateStatus = vi.fn().mockResolvedValue(undefined);
    let importCompleted = false;
    const repos = {
      invoices: {
        findBySalesOrderId: vi.fn().mockResolvedValue([{ status: '入金済' }]),
      },
      salesOrders: {
        findLinesByOrderId: vi.fn().mockResolvedValue([makeOrderLine('line-1', '出荷済')]),
        updateLineStatus,
        updateStatus,
      },
      purchaseOrders: {
        findByOrderLineId: vi.fn().mockResolvedValue({ id: 'po-1' }),
      },
      importApplications: {
        findByPurchaseOrderId: vi.fn().mockImplementation(async () => ({
          id: 'import-1',
          mhlwStatus: '確認済（許可証受領）',
          customsStatus: importCompleted ? '通関済' : '許可証を通関部へ送付済',
        })),
      },
    } as unknown as RepositoryContext;

    expect(await completeOrderIfPaidAndDelivered(repos, 'order-1', actor.id)).toBe(false);
    expect(updateStatus).toHaveBeenCalledWith('order-1', '輸入・輸送中', actor.id);
    expect(updateLineStatus).not.toHaveBeenCalled();

    importCompleted = true;
    updateStatus.mockClear();
    expect(await completeOrderIfPaidAndDelivered(repos, 'order-1', actor.id)).toBe(true);
    expect(updateLineStatus).toHaveBeenCalledWith('line-1', '完了', actor.id);
    expect(updateStatus).toHaveBeenCalledWith('order-1', '完了', actor.id);
  });

  it('実入金が請求額に達していない場合は入金済みへ変更しない', async () => {
    const invoice = {
      id: 'inv-1', invoiceNo: 'inv261210-01', customerId: 'cust-1', invoiceDate: '2026-12-10',
      dueDate: null, invoiceType: 'monthly', billingMonth: '2026-12-01', closingDate: '2026-12-31',
      sentDate: null, sendMethod: null, paymentNotifiedDate: null, documentUrl: null,
      paymentAlertDate: null, amount: 4290, currency: 'JPY', status: '請求済', paymentStatus: 'unpaid',
      paymentStatusLabel: '未入金', isActive: true, lines: [], payments: [], paidAmount: 0,
      unpaidAmount: 4290, salesOrderIds: ['order-1'], createdAt: '', updatedAt: '',
    } as InvoiceEntity;
    const updatePaymentStatus = vi.fn();
    const savePayment = vi.fn();
    const repos = {
      invoices: {
        findById: vi.fn().mockResolvedValue(invoice),
        getTotalPaidAmount: vi.fn().mockResolvedValue(0),
        updatePaymentStatus,
        savePayment,
      },
    } as unknown as RepositoryContext;
    const service = new BillingService({ repos, run: async (work) => work(repos) });

    await expect(service.updatePaymentStatus('inv-1', {
      toStatus: 'paid', changedOn: '2026-12-10', correction: true, note: '手動変更',
    }, actor)).rejects.toThrow('入金合計が請求金額に達していないため、入金済みにできません');
    expect(updatePaymentStatus).not.toHaveBeenCalled();
    expect(savePayment).not.toHaveBeenCalled();
  });

  it('請求額を更新し、入金済金額を下回る変更は拒否する', async () => {
    const invoice = {
      id: 'inv-1', invoiceNo: 'inv261210-01', customerId: 'cust-1', invoiceDate: '2026-12-10',
      dueDate: null, invoiceType: 'per_order', billingMonth: null, closingDate: null,
      sentDate: null, sendMethod: null, paymentNotifiedDate: null, documentUrl: null,
      paymentAlertDate: null, amount: 4290, currency: 'JPY', status: '一部入金', paymentStatus: 'unpaid',
      paymentStatusLabel: '未入金', isActive: true, lines: [], payments: [], paidAmount: 1000,
      unpaidAmount: 3290, salesOrderIds: ['order-1'], createdAt: '', updatedAt: '',
    } as InvoiceEntity;
    const updateSending = vi.fn();
    const saveAmountHistory = vi.fn();
    const repos = {
      invoices: {
        findById: vi.fn().mockResolvedValue(invoice),
        getTotalPaidAmount: vi.fn().mockResolvedValue(1000),
        updateSending,
        saveAmountHistory,
      },
      options: { list: vi.fn().mockResolvedValue([]) },
    } as unknown as RepositoryContext;
    const service = new BillingService({ repos, run: async (work) => work(repos) });

    await service.updateSending('inv-1', { amount: 5000 }, actor);
    expect(updateSending).toHaveBeenCalledWith(
      'inv-1',
      expect.objectContaining({ amount: 5000 }),
      actor.id,
    );
    expect(saveAmountHistory).toHaveBeenCalledWith(expect.objectContaining({
      invoiceId: 'inv-1', previousAmount: 4290, newAmount: 5000, currency: 'JPY', changedBy: actor.id,
    }));

    await expect(service.updateSending('inv-1', { amount: 999 }, actor))
      .rejects.toThrow('請求額を入金済金額より小さくすることはできません');
  });
});

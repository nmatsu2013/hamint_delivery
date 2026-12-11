import { describe, expect, it, vi } from 'vitest';
import { SalesOrderService } from '../../src/server/service/sales-order.service';
import type { Actor } from '../../src/server/domain/entities/actor.entity';
import type { SalesOrderEntity } from '../../src/server/domain/entities/sales-order.entity';
import type { RepositoryContext } from '../../src/server/domain/repositories/unit-of-work.interface';

const actor: Actor = { id: 'actor-1', userId: 'hamint_user', role:'admin' };

function makeOrder(status: SalesOrderEntity['status'] = '受付'): SalesOrderEntity {
  return {
    id: 'order-1',
    orderNo: 'so261127-01',
    orderDate: '2026-11-27',
    customerId: 'cust-1',
    shipToId: 'ship-1',
    requestedDate: null,
    status,
    totalAmount: 1000,
    currency: 'JPY',
    note: null,
    salesRep: null,
    orderChannel: null,
    dealType: null,
    billingNote: null,
    isActive: true,
    lines: [
      {
        id: 'line-1',
        salesOrderId: 'order-1',
        productId: 'prod-1',
        quantity: 1,
        unitPrice: 1000,
        orderUnit: null,
        pieceQty: 10,
        productNote: null,
        stockCheckStatus: null,
        currency: 'JPY',
        lineStatus: '受付',
        shippedQuantity: 0,
        isActive: true,
      },
    ],
    createdAt: '',
    updatedAt: '',
  };
}

describe('SalesOrderService', () => {
  it('運用情報の更新で別の受注の明細IDを送るとエラーになる', async () => {
    const repos = {
      salesOrders: { findById: vi.fn().mockResolvedValue(makeOrder('受付')) },
      options: { exists: vi.fn().mockResolvedValue(true) },
    } as unknown as RepositoryContext;
    const service = new SalesOrderService({ repos, run: async (work) => work(repos) });

    await expect(
      service.updateManagement(
        'order-1',
        { lines: [{ id: 'other-order-line', stockCheckStatus: '済' }] },
        actor,
      ),
    ).rejects.toThrow('この受注に属していません');
  });

  it('取消済み受注は運用情報を更新できない', async () => {
    const repos = {
      salesOrders: { findById: vi.fn().mockResolvedValue(makeOrder('取消')) },
    } as unknown as RepositoryContext;
    const service = new SalesOrderService({ repos, run: async (work) => work(repos) });

    await expect(
      service.updateManagement('order-1', { billingNote: 'メモ' }, actor),
    ).rejects.toThrow('取消済みの受注は更新できません');
  });

  it('進み具合：直送のとき入庫ステップが skipped になる', async () => {
    const order = makeOrder('輸入・輸送中');
    const repos = {
      salesOrders: { findById: vi.fn().mockResolvedValue(order) },
      purchaseOrders: { findByOrderLineId: vi.fn().mockResolvedValue(null) },
      importApplications: { findByPurchaseOrderId: vi.fn().mockResolvedValue(null) },
      shipments: {
        findBySalesOrderId: vi.fn().mockResolvedValue([
          {
            id: 'sh-1',
            direction: 'direct',
            shippedDate: '2026-11-27',
            deliveredDate: null,
          },
        ]),
      },
      invoices: { findBySalesOrderId: vi.fn().mockResolvedValue([]) },
      orderStatusNotes: { listBySalesOrderId: vi.fn().mockResolvedValue([]) },
      customers: { findById: vi.fn().mockResolvedValue({ billingCycle:'per_order' }) },
    } as unknown as RepositoryContext;

    const service = new SalesOrderService({ repos, run: async (work) => work(repos) });
    const detail = await service.getFullDetail('order-1');
    expect(detail.progress.map((step)=>step.label)).toEqual([
      '受注','請求','入金','発注','輸送業者予約','輸入確認・通関','配達',
    ]);
  });

  it('受注の請求状態が入金済みなら入金ステップを完了にする', async () => {
    const order = { ...makeOrder('完了'), paymentStatus: '入金済み' as const };
    const repos = {
      salesOrders: { findById: vi.fn().mockResolvedValue(order) },
      purchaseOrders: { findByOrderLineId: vi.fn().mockResolvedValue(null) },
      importApplications: { findByPurchaseOrderId: vi.fn().mockResolvedValue(null) },
      shipments: { findBySalesOrderId: vi.fn().mockResolvedValue([]) },
      invoices: {
        findBySalesOrderId: vi.fn().mockResolvedValue([
          {
            id: 'invoice-1',
            status: '請求済',
            paymentStatus: 'unpaid',
            paymentNotifiedDate: null,
            sentDate: '2026-11-11',
            payments: [],
            unpaidAmount: 1000,
          },
        ]),
      },
      orderStatusNotes: { listBySalesOrderId: vi.fn().mockResolvedValue([]) },
      customers: { findById: vi.fn().mockResolvedValue({ billingCycle:'per_order' }) },
    } as unknown as RepositoryContext;

    const service = new SalesOrderService({ repos, run: async (work) => work(repos) });
    const detail = await service.getFullDetail('order-1');

    expect(detail.progress.find((step)=>step.key==='payment')?.completed).toBe(true);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { QuotationService } from '../../src/server/service/quotation.service';
import { SalesOrderService } from '../../src/server/service/sales-order.service';
import type { Actor } from '../../src/server/domain/entities/actor.entity';
import type { QuotationEntity } from '../../src/server/domain/entities/quotation.entity';
import type { RepositoryContext } from '../../src/server/domain/repositories/unit-of-work.interface';

const actor: Actor = { id: 'actor-1', userId: 'hamint_user', role:'admin' };

describe('QuotationService', () => {
  it('明細0件でエラーになり、本数が自動計算される', async () => {
    let savedQuotation: QuotationEntity | null = null;
    const repos = {
      customers: { findById: vi.fn().mockResolvedValue({ id: 'cust-1', clinicName: 'テスト' }) },
      products: {
        findById: vi.fn().mockResolvedValue({
          id: 'prod-1',
          productCode: 'P001',
          productName: '糸',
          packQty: 10,
          newPrice: 1000,
          orderLineType: 'product',
          isActive: true,
        }),
      },
      options: { exists: vi.fn().mockResolvedValue(true) },
      quotations: {
        generateQuotationNo: vi.fn().mockResolvedValue('見261127-01'),
        save: vi.fn(async (q: QuotationEntity) => {
          savedQuotation = q;
        }),
        findById: vi.fn(async () => savedQuotation),
      },
    } as unknown as RepositoryContext;

    const uow = { repos, run: async (work: (r: RepositoryContext) => Promise<unknown>) => work(repos) };
    const salesOrderService = new SalesOrderService(uow as never);
    const service = new QuotationService(uow as never, salesOrderService);

    await expect(
      service.create({ customerId: 'cust-1', lines: [] }, actor),
    ).rejects.toThrow('見積明細を1件以上入力してください');

    const created = await service.create(
      {
        customerId: 'cust-1',
        lines: [{ productId: 'prod-1', quantity: 3 }],
      },
      actor,
    );
    expect(created.lines[0]?.pieceQty).toBe(30);
  });

  it('受注済み見積の更新はエラーになり、変換で salesOrderId が入り、2回目の変換はエラー', async () => {
    const quotation: QuotationEntity = {
      id: 'q-1',
      quotationNo: '見261127-01',
      customerId: 'cust-1',
      salesRep: null,
      requestedDate: '2026-11-27',
      requestMethod: null,
      sentDate: null,
      orderedDate: null,
      salesOrderId: null,
      note: null,
      isActive: true,
      lines: [
        {
          id: 'ql-1',
          quotationId: 'q-1',
          lineNo: 1,
          productId: 'prod-1',
          quantity: 2,
          orderUnit: null,
          pieceQty: 20,
          unitPrice: null,
          currency: 'JPY',
          lineNote: null,
        },
      ],
      createdAt: '',
      updatedAt: '',
    };

    const linkSalesOrder = vi.fn(async (_id: string, salesOrderId: string, orderedDate: string) => {
      quotation.salesOrderId = salesOrderId;
      quotation.orderedDate = orderedDate;
    });

    const repos = {
      quotations: {
        findById: vi.fn(async () => ({ ...quotation })),
        linkSalesOrder,
      },
      customers: {
        findById: vi.fn().mockResolvedValue({ id: 'cust-1', clinicName: 'テスト' }),
        findAddress: vi.fn().mockResolvedValue({ id: 'ship-1', customerId: 'cust-1' }),
      },
      products: {
        findById: vi.fn().mockResolvedValue({
          id: 'prod-1',
          productCode: 'P001',
          productName: '糸',
          packQty: 10,
          newPrice: 1000,
          orderLineType: 'product',
          isActive: true,
        }),
      },
      prices: {
        resolveAnnualQuantityDiscount: vi.fn().mockResolvedValue(null),
      },
      salesOrders: {
        generateOrderNo: vi.fn().mockResolvedValue('so261127-01'),
        save: vi.fn().mockResolvedValue(undefined),
        findById: vi.fn(async (id: string) => ({ id, orderNo: 'so261127-01', lines: [] })),
      },
      options: { exists: vi.fn().mockResolvedValue(true) },
    } as unknown as RepositoryContext;

    const uow = { repos, run: async (work: (r: RepositoryContext) => Promise<unknown>) => work(repos) };
    const salesOrderService = new SalesOrderService(uow as never);
    const service = new QuotationService(uow as never, salesOrderService);

    const order = await service.convertToSalesOrder('q-1', { shipToId: 'ship-1' }, actor);
    expect(linkSalesOrder).toHaveBeenCalledWith('q-1', order.id, expect.any(String), actor.id);

    await expect(
      service.update('q-1', { note: '変更' }, actor),
    ).rejects.toThrow('受注済みの見積は変更できません');

    await expect(
      service.convertToSalesOrder('q-1', { shipToId: 'ship-1' }, actor),
    ).rejects.toThrow('この見積は既に受注へ変換済みです');
  });
});

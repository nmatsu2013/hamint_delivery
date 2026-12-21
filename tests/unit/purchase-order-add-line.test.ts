import { describe, expect, it, vi } from 'vitest';
import { PurchaseOrderService } from '../../src/server/service/purchase-order.service';
import type { Actor } from '../../src/server/domain/entities/actor.entity';
import type { PurchaseOrderEntity } from '../../src/server/domain/entities/purchase-order.entity';
import type { RepositoryContext } from '../../src/server/domain/repositories/unit-of-work.interface';

const actor: Actor = { id: 'actor-1', userId: 'hamint_user', role: 'admin' };

describe('PurchaseOrderService add line', () => {
  it('同じ受注・仕入先・通貨の未発注明細を既存発注へ追加する', async () => {
    const current: PurchaseOrderEntity = {
      id: 'po-1', poNo: 'po261220-01', supplierId: 'supplier-1', orderedDate: '2026-12-20',
      promisedDate: null, scheduledShipDate: null, confirmedShipDate: null, currency: 'KRW',
      totalAmount: 1000, status: '発注済', note: null, boxStatus: null, packingListStatus: null,
      payoneerSubmittedDate: null, isActive: true, createdAt: '', updatedAt: '',
      lines: [{ id: 'po-line-1', purchaseOrderId: 'po-1', productId: 'product-1', quantity: 1,
        unitCost: 1000, currency: 'KRW', salesOrderLineId: 'so-line-1', appliedHsCode: null,
        dutyRate: null, dutyAmount: null, dutyCurrency: 'JPY', receivedDate: null,
        inspectorId: null, goodQty: null, defectQty: null, damagedQty: null,
        claimStatus: null, claimNote: null, isActive: true }],
    };
    const addedLine = { id: 'so-line-2', salesOrderId: 'order-1', productId: 'product-2',
      productCode: 'P002', productName: '追加製品', modelNo: 'M002', supplierId: 'supplier-1',
      quantity: 2, unitPrice: 2000, currency: 'JPY', lineStatus: '受付', shippedQuantity: 0,
      orderUnit: null, pieceQty: null, productNote: null, stockCheckStatus: null, isActive: true };
    const addLines = vi.fn();
    const repos = {
      purchaseOrders: {
        findById: vi.fn().mockResolvedValue(current), supplierExists: vi.fn().mockResolvedValue(true),
        hasActiveDownstream: vi.fn().mockResolvedValue(false), findByOrderLineId: vi.fn().mockResolvedValue(null),
        updateEditable: vi.fn(), addLines,
      },
      salesOrders: {
        findLinesByIds: vi.fn().mockResolvedValue([addedLine]),
        findOrderIdsByLineIds: vi.fn().mockResolvedValue(['order-1']),
        updateLineStatus: vi.fn(), findLinesByOrderId: vi.fn().mockResolvedValue([{ ...addedLine, lineStatus: '発注済' }]),
        updateStatus: vi.fn(),
      },
      prices: { resolveSupplierCost: vi.fn().mockResolvedValue({ cost: 1500, currency: 'KRW' }) },
    } as unknown as RepositoryContext;
    const service = new PurchaseOrderService({ repos, run: async (work) => work(repos) });

    await service.update('po-1', {
      supplierId: 'supplier-1', orderedDate: '2026-12-20', scheduledShipDate: null,
      confirmedShipDate: null, currency: 'KRW', note: null, boxStatus: null,
      packingListStatus: null, payoneerSubmittedDate: null,
      lines: [{ id: 'po-line-1', quantity: 1, unitCost: 1000 }],
      newSalesOrderLineIds: ['so-line-2'],
    }, actor);

    expect(addLines).toHaveBeenCalledWith('po-1', [expect.objectContaining({
      productId: 'product-2', salesOrderLineId: 'so-line-2', quantity: 2,
      unitCost: 1500, currency: 'KRW',
    })], actor.id);
    expect(repos.salesOrders.updateLineStatus).toHaveBeenCalledWith('so-line-2', '発注済', actor.id);
  });
});

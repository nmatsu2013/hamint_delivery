import { describe, expect, it } from 'vitest';
import { derivePurchaseOrderStatus } from '../../src/server/domain/entities/workflow-status';

const line = (overrides: Partial<{ quantity: number; receivedDate: string | null; goodQty: number | null; defectQty: number | null; damagedQty: number | null }> = {}) => ({
  quantity: 10,
  receivedDate: null,
  goodQty: null,
  defectQty: null,
  damagedQty: null,
  ...overrides,
});

describe('derivePurchaseOrderStatus', () => {
  it('入荷も輸送もなければ発注済', () => {
    expect(derivePurchaseOrderStatus({ currentStatus: '発注済', lines: [line()], hasShippedTransport: false }))
      .toBe('発注済');
  });

  it('国際輸送・直送が発送済なら配達中', () => {
    expect(derivePurchaseOrderStatus({ currentStatus: '発注済', lines: [line()], hasShippedTransport: true }))
      .toBe('配達中');
  });

  it('一部明細だけ検品・入荷済なら一部入荷', () => {
    expect(derivePurchaseOrderStatus({
      currentStatus: '配達中',
      lines: [line({ receivedDate: '2026-12-15', goodQty: 10 }), line()],
      hasShippedTransport: true,
    })).toBe('一部入荷');
  });

  it('全有効明細の入荷数量が発注数量以上なら入荷完了', () => {
    expect(derivePurchaseOrderStatus({
      currentStatus: '一部入荷',
      lines: [
        line({ receivedDate: '2026-12-15', goodQty: 8, defectQty: 2, damagedQty: 0 }),
        line({ receivedDate: '2026-12-15', goodQty: 10 }),
      ],
      hasShippedTransport: true,
    })).toBe('入荷完了');
  });

  it('取消は専用操作の状態を維持する', () => {
    expect(derivePurchaseOrderStatus({
      currentStatus: '取消',
      lines: [line({ receivedDate: '2026-12-15', goodQty: 10 })],
      hasShippedTransport: true,
    })).toBe('取消');
  });
});

import { describe, expect, it } from 'vitest';
import {
  CancelPurchaseOrderSchema,
  UpdatePurchaseOrderSchema,
} from '../../src/server/handler/dto/request.schemas';

describe('発注編集APIの状態入力（GAP-05）', () => {
  const base = {
    supplierId: '11111111-1111-4111-8111-111111111111',
    orderedDate: '2026-12-15',
    scheduledShipDate: '2026-12-20',
    confirmedShipDate: '2026-12-22',
    currency: 'JPY',
    note: null,
    boxStatus: null,
    packingListStatus: null,
    payoneerSubmittedDate: null,
    lines: [{
      id: '22222222-2222-4222-8222-222222222222',
      quantity: 1,
      unitCost: 100,
    }],
  };

  it('statusを送ってもスキーマの更新入力に含まれない', () => {
    const parsed = UpdatePurchaseOrderSchema.parse({ ...base, status: '取消' });
    expect('status' in parsed).toBe(false);
    expect(parsed.scheduledShipDate).toBe('2026-12-20');
    expect(parsed.confirmedShipDate).toBe('2026-12-22');
  });

  it('取消は専用APIで理由が必須', () => {
    expect(CancelPurchaseOrderSchema.safeParse({ reason: '' }).success).toBe(false);
    expect(CancelPurchaseOrderSchema.safeParse({ reason: 'メーカー都合' }).success).toBe(true);
  });
});

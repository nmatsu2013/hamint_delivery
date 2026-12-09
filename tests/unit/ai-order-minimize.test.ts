import { describe, expect, it } from 'vitest';
import {
  assertReferencedIdsWereObserved,
  collectObservedIds,
  mergeObservedIds,
  minimizeCustomers,
  minimizeProducts,
} from '../../src/frontend/features/aiOrder/agent/minimizeToolResult';
import type { AiOrderDraft, ObservedIds } from '../../src/shared/ai-order.types';

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const ADDRESS_ID = '22222222-2222-4222-8222-222222222222';
const PRODUCT_ID = '33333333-3333-4333-8333-333333333333';

const draft: AiOrderDraft = {
  draftId: '44444444-4444-4444-8444-444444444444',
  customerId: CUSTOMER_ID,
  customerName: 'さくら美容クリニック',
  shipToId: ADDRESS_ID,
  shipToName: '本院',
  orderChannel: 'MAIL',
  lines: [
    {
      productId: PRODUCT_ID,
      productCode: 'P001',
      productName: 'Fiora thread Cog 360',
      quantity: 50,
      orderUnit: '箱',
      unitPrice: 1000,
    },
  ],
};

const observed: ObservedIds = {
  customerIds: [CUSTOMER_ID],
  addressIds: [ADDRESS_ID],
  productIds: [PRODUCT_ID],
};

describe('AIへ送るTool結果の最小化', () => {
  it('F-04 顧客の電話・メール・備考・支払条件をAIへ返さない', () => {
    const result = minimizeCustomers([
      {
        id: CUSTOMER_ID,
        customerCode: 'C001',
        clinicName: 'さくら美容クリニック',
        region: '東京',
        matchedAlias: 'さくら皮フ科',
        tel: '03-0000-0000',
        email: 'secret@example.com',
        note: '社外秘の備考',
        paymentTerms: '末日締め',
        licenseInfo: 'ライセンス情報',
      } as never,
    ]);

    expect(result.items[0]).toEqual({
      id: CUSTOMER_ID,
      customerCode: 'C001',
      clinicName: 'さくら美容クリニック',
      region: '東京',
      matchedAlias: 'さくら皮フ科',
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('secret@example.com');
    expect(serialized).not.toContain('03-0000-0000');
    expect(serialized).not.toContain('社外秘');
    expect(serialized).not.toContain('ライセンス');
  });

  it('商品は許可フィールドだけに限定する', () => {
    const result = minimizeProducts([
      {
        id: PRODUCT_ID,
        productCode: 'P001',
        productName: 'Fiora thread Cog 360',
        modelNo: 'M-1',
        specNote: '36cm',
        packQty: 10,
        unit: '箱',
        isActive: true,
        regulatoryInfo: '内部情報',
        storageCondition: '冷暗所',
      } as never,
    ]);

    expect(result.items[0]).toEqual({
      id: PRODUCT_ID,
      productCode: 'P001',
      productName: 'Fiora thread Cog 360',
      modelNo: 'M-1',
      specNote: '36cm',
      packQty: 10,
      unit: '箱',
      isActive: true,
    });
    expect(JSON.stringify(result)).not.toContain('内部情報');
  });

  it('検索結果のIDだけを観測済みとして記録する', () => {
    expect(
      collectObservedIds(
        { id: 'c1', name: 'searchCustomers', args: { keyword: 'さくら' } },
        { items: [{ id: CUSTOMER_ID }, { id: 'not-an-id' }] },
      ),
    ).toEqual({ customerIds: [CUSTOMER_ID, 'not-an-id'] });

    const target: ObservedIds = { customerIds: [], addressIds: [], productIds: [] };
    mergeObservedIds(target, { customerIds: [CUSTOMER_ID] });
    mergeObservedIds(target, { customerIds: [CUSTOMER_ID] });
    expect(target.customerIds).toEqual([CUSTOMER_ID]);
  });

  it('F-05 架空の顧客ID・商品IDの下書きは反映しない', () => {
    expect(() => assertReferencedIdsWereObserved(draft, observed)).not.toThrow();
    expect(() =>
      assertReferencedIdsWereObserved(
        { ...draft, customerId: '99999999-9999-4999-8999-999999999999' },
        observed,
      ),
    ).toThrow('検索結果に存在しない');
    expect(() =>
      assertReferencedIdsWereObserved(
        {
          ...draft,
          lines: [
            {
              ...draft.lines[0],
              productId: '99999999-9999-4999-8999-999999999998',
            },
          ],
        },
        observed,
      ),
    ).toThrow('検索結果に存在しない');
  });
});

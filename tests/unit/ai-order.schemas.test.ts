import { describe, expect, it } from 'vitest';
import {
  agentNextRequestSchema,
  aiOrderDraftSchema,
  toolCallSchema,
} from '../../src/shared/ai-order.schemas';

const REQUEST_ID = '11111111-1111-4111-8111-111111111111';
const SESSION_ID = '22222222-2222-4222-8222-222222222222';
const DRAFT_ID = '33333333-3333-4333-8333-333333333333';
const CUSTOMER_ID = '44444444-4444-4444-8444-444444444444';
const ADDRESS_ID = '55555555-5555-4555-8555-555555555555';
const PRODUCT_ID = '66666666-6666-4666-8666-666666666666';

const draft = {
  draftId: DRAFT_ID,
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

describe('AI受注の共通Zodスキーマ', () => {
  it('初回入力はrequestIdとinputだけで通る', () => {
    expect(agentNextRequestSchema.safeParse({ requestId: REQUEST_ID, input: '受注' }).success).toBe(
      true,
    );
  });

  it('inputとresultsの同時指定は拒否する', () => {
    const result = agentNextRequestSchema.safeParse({
      requestId: REQUEST_ID,
      input: '受注',
      results: [{ toolCallId: 'c1', ok: true }],
    });
    expect(result.success).toBe(false);
  });

  it('継続はsessionId・revision・resultsが必要', () => {
    expect(
      agentNextRequestSchema.safeParse({
        requestId: REQUEST_ID,
        sessionId: SESSION_ID,
        revision: 1,
        results: [{ toolCallId: 'c1', ok: true, data: { items: [] } }],
      }).success,
    ).toBe(true);
    expect(
      agentNextRequestSchema.safeParse({
        requestId: REQUEST_ID,
        results: [{ toolCallId: 'c1', ok: true }],
      }).success,
    ).toBe(false);
  });

  it('数量は999,999以下、明細は1件以上を強制する', () => {
    expect(
      aiOrderDraftSchema.safeParse({
        ...draft,
        lines: [{ ...draft.lines[0], quantity: 1_000_000 }],
      }).success,
    ).toBe(false);
    expect(aiOrderDraftSchema.safeParse({ ...draft, lines: [] }).success).toBe(false);
  });

  it('下書きの未知フィールドは拒否する', () => {
    expect(aiOrderDraftSchema.safeParse({ ...draft, customerEmail: 'x@example.com' }).success).toBe(
      false,
    );
  });

  it('fillOrderFormのTool CallはdraftId必須', () => {
    expect(
      toolCallSchema.safeParse({ id: 'c1', name: 'fillOrderForm', args: draft }).success,
    ).toBe(true);
    const { draftId: _draftId, ...withoutDraftId } = draft;
    expect(
      toolCallSchema.safeParse({ id: 'c1', name: 'fillOrderForm', args: withoutDraftId }).success,
    ).toBe(false);
  });

  it('fillPurchaseOrderDocumentFormは発注書の明細を検証する', () => {
    const args = {
      sourcePurchaseOrderNo: 'po261211-02',
      supplierName: 'MINPLUS',
      orderDate: '2026-12-11',
      shippingDate: '2026-12-18',
      currency: 'KRW',
      lines: [
        {
          productCode: 'A-1-009',
          productName: 'Fiora thread PDO Cog 360 USP1',
          quantity: 4,
          unitPrice: 13600,
        },
      ],
    };
    expect(
      toolCallSchema.safeParse({
        id: 'c2',
        name: 'fillPurchaseOrderDocumentForm',
        args,
      }).success,
    ).toBe(true);
    expect(
      toolCallSchema.safeParse({
        id: 'c2',
        name: 'fillPurchaseOrderDocumentForm',
        args: { ...args, lines: [] },
      }).success,
    ).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { SalesOrderService } from '../../src/server/service/sales-order.service';
import { hashIdempotencyPayload } from '../../src/server/service/idempotency';
import type { Actor } from '../../src/server/domain/entities/actor.entity';
import type {
  CreateSalesOrderInput,
  SalesOrderEntity,
} from '../../src/server/domain/entities/sales-order.entity';
import type { RepositoryContext } from '../../src/server/domain/repositories/unit-of-work.interface';

const actor: Actor = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: 'hamint_user',
  role: 'admin',
};
const KEY = '22222222-2222-4222-8222-222222222222';
const CUSTOMER = '33333333-3333-4333-8333-333333333333';
const ADDRESS = '44444444-4444-4444-8444-444444444444';
const PRODUCT = '55555555-5555-4555-8555-555555555555';

const input: CreateSalesOrderInput = {
  customerId: CUSTOMER,
  shipToId: ADDRESS,
  orderChannel: 'MAIL',
  lines: [{ productId: PRODUCT, quantity: 2 }],
};

function makeOrder(): SalesOrderEntity {
  return {
    id: 'order-1',
    orderNo: 'so261208-01',
    orderDate: '2026-12-08',
    customerId: CUSTOMER,
    shipToId: ADDRESS,
    requestedDate: null,
    status: '受付',
    totalAmount: 2000,
    currency: 'JPY',
    note: null,
    salesRep: null,
    orderChannel: 'MAIL',
    dealType: null,
    billingNote: null,
    isActive: true,
    lines: [],
    createdAt: '',
    updatedAt: '',
  } as SalesOrderEntity;
}

function makeRepos(options: {
  existing?: { orderId: string; requestHash: string } | null;
  existingQueue?: Array<{ orderId: string; requestHash: string } | null>;
  saveError?: unknown;
}) {
  const save = vi.fn(async () => {
    if (options.saveError) throw options.saveError;
  });
  const findByIdempotency = vi.fn(async () => null as { orderId: string; requestHash: string } | null);
  if (options.existingQueue) {
    for (const value of options.existingQueue) {
      findByIdempotency.mockResolvedValueOnce(value);
    }
  } else {
    findByIdempotency.mockResolvedValue(options.existing ?? null);
  }
  const repos = {
    customers: {
      findById: vi.fn(async () => ({ id: CUSTOMER, clinicName: 'テストクリニック' })),
      findAddress: vi.fn(async () => ({
        id: ADDRESS,
        customerId: CUSTOMER,
        shipToName: '本院',
      })),
    },
    options: { exists: vi.fn(async () => true) },
    products: {
      findById: vi.fn(async () => ({
        id: PRODUCT,
        productCode: 'P001',
        productName: '製品',
        modelNo: 'M-1',
        specNote: null,
        supplierId: 'supplier-1',
        packQty: 10,
        isActive: true,
      })),
    },
    prices: {
      resolveCustomerUnitPrice: vi.fn(async () => 1000),
      resolveStandardUnitPrice: vi.fn(async () => null),
      resolveCustomerDiscountRate: vi.fn(async () => null),
    },
    salesOrders: {
      generateOrderNo: vi.fn(async () => 'so261208-01'),
      save,
      findByIdempotency,
      findById: vi.fn(async () => makeOrder()),
    },
  } as unknown as RepositoryContext;
  return { repos, save, findByIdempotency };
}

function createService(repos: RepositoryContext): SalesOrderService {
  return new SalesOrderService({ repos, run: async (work) => work(repos) });
}

describe('SalesOrderService のIdempotency-Key', () => {
  it('同じactor/キー/内容の再送は既存受注を返し、新規作成しない', async () => {
    const { repos, save } = makeRepos({
      existing: { orderId: 'order-1', requestHash: hashIdempotencyPayload(input) },
    });
    const service = createService(repos);

    const result = await service.createOrder(input, actor, KEY);

    expect(result.created).toBe(false);
    expect(result.order.id).toBe('order-1');
    expect(save).not.toHaveBeenCalled();
  });

  it('同じキーで内容が異なる場合はIDEMPOTENCY_KEY_REUSEDにする', async () => {
    const { repos } = makeRepos({
      existing: { orderId: 'order-1', requestHash: 'different-hash' },
    });
    const service = createService(repos);

    await expect(service.createOrder(input, actor, KEY)).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
  });

  it('新しいキーでは受注を1件作成し、ハッシュを保存する', async () => {
    const { repos, save } = makeRepos({ existing: null });
    const service = createService(repos);

    const result = await service.createOrder(input, actor, KEY);

    expect(result.created).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    const [, idempotency] = save.mock.calls[0] as unknown as [
      SalesOrderEntity,
      { actorId: string; key: string; requestHash: string },
    ];
    expect(idempotency).toEqual({
      actorId: actor.id,
      key: KEY,
      requestHash: hashIdempotencyPayload(input),
    });
  });

  it('同時送信のunique制約違反は同じキーの受注を再取得して返す', async () => {
    const { repos, save } = makeRepos({
      existingQueue: [null, { orderId: 'order-1', requestHash: hashIdempotencyPayload(input) }],
      saveError: Object.assign(new Error('duplicate'), { code: '23505' }),
    });
    const service = createService(repos);

    const result = await service.createOrder(input, actor, KEY);

    expect(result.created).toBe(false);
    expect(result.order.id).toBe('order-1');
    expect(save).toHaveBeenCalledTimes(1);
  });
});

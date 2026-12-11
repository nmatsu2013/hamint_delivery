import { describe, expect, it, vi } from 'vitest';
import { PriceService } from '../../src/server/service/price.service';
import { BusinessRuleViolationError } from '../../src/server/domain/errors/domain.error';
import type { RepositoryContext } from '../../src/server/domain/repositories/unit-of-work.interface';
import type { IUnitOfWork } from '../../src/server/domain/repositories/unit-of-work.interface';

function makeService(options: {
  customerPrice?: number | null;
  newPrice?: number | null;
  discountRate?: number | null;
}) {
  const prices = {
    resolveCustomerUnitPrice: vi.fn().mockResolvedValue(options.customerPrice ?? null),
    resolveStandardUnitPrice: vi.fn(),
    resolveCustomerDiscountRate: vi.fn().mockResolvedValue(options.discountRate ?? null),
    resolveSupplierCost: vi.fn(),
  };
  const products = {
    findById: vi.fn().mockResolvedValue({
      orderLineType: 'product',
      newPrice: options.newPrice ?? null,
    }),
  };
  const repos = { prices, products } as unknown as RepositoryContext;
  const uow: IUnitOfWork = {
    repos,
    run: async (work) => work(repos),
  };
  return { service: new PriceService(uow), prices, repos };
}

describe('PriceService (UC-01)', () => {
  it('顧客別単価があれば最優先する', async () => {
    const { service, prices } = makeService({ customerPrice: 440, newPrice: 450 });
    await expect(service.resolveUnitPrice('c1', 'p1', '2026-11-24')).resolves.toBe(440);
    expect(prices.resolveStandardUnitPrice).not.toHaveBeenCalled();
  });

  it('顧客別単価がなければ製品の新価格を使う', async () => {
    const { service, repos } = makeService({ customerPrice: null, newPrice: 450 });
    await expect(service.resolveDetailedWith(repos, 'c1', 'p1', '2026-11-24')).resolves.toEqual({
      unitPrice: 450,
      listUnitPrice: 450,
      discountRate: null,
      source: 'product_new_price',
    });
  });

  it('単価がなければBusinessRuleViolationError', async () => {
    const { service } = makeService({});
    await expect(service.resolveUnitPrice('c1', 'p1', '2026-11-24')).rejects.toThrow(
      BusinessRuleViolationError,
    );
  });

  it('適用日が不正ならBusinessRuleViolationError', async () => {
    const { service } = makeService({ newPrice: 450 });
    await expect(service.resolveUnitPrice('c1', 'p1', '2026/11/24')).rejects.toThrow(
      '単価適用日が不正です',
    );
  });

  it('製品新価格1,005円に年間割引10%を適用すると904円になる', async () => {
    const { service, repos } = makeService({ newPrice: 1005, discountRate: 10 });
    const result = await service.resolveDetailedWith(repos, 'c1', 'p1', '2026-12-09');
    expect(result).toEqual({
      unitPrice: 904,
      listUnitPrice: 1005,
      discountRate: 10,
      source: 'discount_rate',
    });
  });

  it('顧客別単価がある場合は年間割引を重複適用しない', async () => {
    const { service, prices, repos } = makeService({
      customerPrice: 900,
      newPrice: 1005,
      discountRate: 10,
    });
    const result = await service.resolveDetailedWith(repos, 'c1', 'p1', '2026-12-09');
    expect(result).toEqual({
      unitPrice: 900,
      listUnitPrice: null,
      discountRate: null,
      source: 'customer_price',
    });
    expect(prices.resolveCustomerDiscountRate).not.toHaveBeenCalled();
  });
});

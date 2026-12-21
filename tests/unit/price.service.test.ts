import { describe, expect, it, vi } from 'vitest';
import { PriceService } from '../../src/server/service/price.service';
import { BusinessRuleViolationError } from '../../src/server/domain/errors/domain.error';
import type { RepositoryContext } from '../../src/server/domain/repositories/unit-of-work.interface';
import type { IUnitOfWork } from '../../src/server/domain/repositories/unit-of-work.interface';

function makeService(options: {
  newPrice?: number | null;
}) {
  const prices = {
    resolveAnnualQuantityDiscount: vi.fn(),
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
  it('製品の新価格を使う', async () => {
    const { service, repos } = makeService({ newPrice: 450 });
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

});

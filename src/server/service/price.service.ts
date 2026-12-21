import { BusinessRuleViolationError } from '../domain/errors/domain.error.js';
import type { RepositoryContext } from '../domain/repositories/unit-of-work.interface.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { isValidDateString } from '../config/date.js';

/**
 * UC-01: 製品マスタの新価格から単価を解決する。
 */
export class PriceService {
  constructor(private readonly uow: IUnitOfWork) {}

  async resolveUnitPrice(customerId: string, productId: string, targetDate: string): Promise<number> {
    return (await this.resolveDetailedWith(this.uow.repos, customerId, productId, targetDate)).unitPrice;
  }

  async resolveWith(
    repos: RepositoryContext,
    customerId: string,
    productId: string,
    targetDate: string,
  ): Promise<number> {
    return (await this.resolveDetailedWith(repos,customerId,productId,targetDate)).unitPrice;
  }

  async resolveDetailedWith(repos:RepositoryContext,customerId:string,productId:string,targetDate:string):Promise<{
    unitPrice:number;listUnitPrice:number|null;discountRate:number|null;source:'customer_price'|'discount_rate'|'product_new_price'|'adjustment'
  }> {
    if (!isValidDateString(targetDate)) {
      throw new BusinessRuleViolationError(`単価適用日が不正です: ${targetDate}`);
    }
    const product = typeof repos.products?.findById === 'function'
      ? await repos.products.findById(productId)
      : null;
    if (product?.orderLineType && product.orderLineType !== 'product') {
      if (product.adjustmentUnitPrice === null || product.adjustmentUnitPrice === undefined) {
        throw new BusinessRuleViolationError('送料・値引きの初期金額が設定されていません');
      }
      return {
        unitPrice: product.adjustmentUnitPrice,
        listUnitPrice: null,
        discountRate: null,
        source: 'adjustment',
      };
    }
    const productNewPrice = product?.newPrice;
    if (productNewPrice === null || productNewPrice === undefined) {
      throw new BusinessRuleViolationError('製品の新価格が設定されていません');
    }
    return {unitPrice:productNewPrice,listUnitPrice:productNewPrice,discountRate:null,source:'product_new_price'};
  }
}

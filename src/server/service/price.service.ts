import { BusinessRuleViolationError } from '../domain/errors/domain.error.js';
import type { RepositoryContext } from '../domain/repositories/unit-of-work.interface.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';
import { isValidDateString } from '../config/date.js';

/**
 * UC-01: 顧客別単価 → 標準単価の順で単価を解決する。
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
    unitPrice:number;listUnitPrice:number|null;discountRate:number|null;source:'customer_price'|'discount_rate'|'standard'
  }> {
    if (!isValidDateString(targetDate)) {
      throw new BusinessRuleViolationError(`単価適用日が不正です: ${targetDate}`);
    }
    const customerPrice = await repos.prices.resolveCustomerUnitPrice(
      customerId,
      productId,
      targetDate,
    );
    if (customerPrice !== null) {
      return {unitPrice:customerPrice,listUnitPrice:null,discountRate:null,source:'customer_price'};
    }
    const standardPrice = await repos.prices.resolveStandardUnitPrice(productId, targetDate);
    if (standardPrice === null) throw new BusinessRuleViolationError('製品の有効な単価が設定されていません');
    const discountRate=typeof repos.prices.resolveCustomerDiscountRate === 'function'
      ? await repos.prices.resolveCustomerDiscountRate(customerId,targetDate) : null;
    if(discountRate!==null){
      const rateHundredths=Math.round(discountRate*100);
      return {unitPrice:Math.floor(standardPrice*(10000-rateHundredths)/10000),listUnitPrice:standardPrice,discountRate,source:'discount_rate'};
    }
    return {unitPrice:standardPrice,listUnitPrice:standardPrice,discountRate:null,source:'standard'};
  }
}

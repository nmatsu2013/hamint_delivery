import type { IPriceRepository } from '../domain/repositories/price.repository.interface.js';
import { toNumber, type Queryable } from './database.js';

export class PgPriceRepository implements IPriceRepository {
  constructor(private readonly db: Queryable) {}

  async resolveAnnualQuantityDiscount(customerId: string, productId: string) {
    const result = await this.db.query<{ rank: string; discount_per_piece: string }>(
      `select rank, discount_per_piece
       from annual_quantity_discount_settings
       where customer_id = $1 and product_id = $2 and is_active
       limit 1`,
      [customerId, productId],
    );
    const row = result.rows[0];
    return row ? { rank: row.rank, discountPerPiece: toNumber(row.discount_per_piece) } : null;
  }

  async resolveSupplierCost(
    productId: string,
    targetDate: string,
  ): Promise<{ cost: number; currency: string } | null> {
    const result = await this.db.query<{ unit_cost: string; currency: string }>(
      `select unit_cost, currency from supplier_prices
       where product_id = $1
         and valid_from <= $2::date and (valid_to is null or valid_to >= $2::date) and is_active
       order by valid_from desc limit 1`,
      [productId, targetDate],
    );
    const row = result.rows[0];
    return row ? { cost: toNumber(row.unit_cost), currency: row.currency } : null;
  }
}

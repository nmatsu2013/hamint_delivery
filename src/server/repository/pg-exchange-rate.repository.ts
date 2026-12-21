import type { IExchangeRateRepository } from '../domain/repositories/exchange-rate.repository.interface.js';
import { toNumber, type Queryable } from './database.js';

export class PgExchangeRateRepository implements IExchangeRateRepository {
  constructor(private readonly db: Queryable) {}

  async findRate(sourceCurrency: string, targetCurrency: string, date: string): Promise<number | null> {
    if (sourceCurrency === targetCurrency) return 1;
    const direct = await this.db.query<{ rate: string }>(
      `select rate from exchange_rates
       where from_currency = $1 and to_currency = $2 and $3::date between valid_from and valid_to
         and is_active
       order by valid_from desc, created_at desc limit 1`,
      [sourceCurrency, targetCurrency, date],
    );
    if (direct.rows[0]) return toNumber(direct.rows[0].rate);
    const inverse = await this.db.query<{ rate: string }>(
      `select rate from exchange_rates
       where from_currency = $1 and to_currency = $2 and $3::date between valid_from and valid_to
         and is_active
       order by valid_from desc, created_at desc limit 1`,
      [targetCurrency, sourceCurrency, date],
    );
    const inverseRate = inverse.rows[0] ? toNumber(inverse.rows[0].rate) : 0;
    return inverseRate > 0 ? 1 / inverseRate : null;
  }
}

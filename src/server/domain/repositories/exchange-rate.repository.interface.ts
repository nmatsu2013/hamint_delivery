export interface IExchangeRateRepository {
  /** 1 sourceCurrency を targetCurrency に換算する、指定日現在のレートを返す。 */
  findRate(sourceCurrency: string, targetCurrency: string, date: string): Promise<number | null>;
}

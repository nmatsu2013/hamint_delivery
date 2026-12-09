import { describe, expect, it } from 'vitest';
import { calculateBillingPeriod } from '../../src/server/domain/entities/billing-period';

describe('calculateBillingPeriod', () => {
  it('20日締めの 2025-10 は 2025-09-21〜2025-10-20', () => {
    expect(calculateBillingPeriod('2025-10', 20)).toEqual({
      from: '2025-09-21',
      to: '2025-10-20',
      closingDate: '2025-10-20',
    });
  });

  it('末締め（31）の 2025-02 は 2025-02-01〜2025-02-28', () => {
    expect(calculateBillingPeriod('2025-02', 31)).toEqual({
      from: '2025-02-01',
      to: '2025-02-28',
      closingDate: '2025-02-28',
    });
  });

  it('うるう年 2028-02 の末締め（31）は 2028-02-01〜2028-02-29', () => {
    expect(calculateBillingPeriod('2028-02', 31)).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
      closingDate: '2028-02-29',
    });
  });
});

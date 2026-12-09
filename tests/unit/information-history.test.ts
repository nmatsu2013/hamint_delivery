import { describe, expect, it } from 'vitest';
import { historyStatus, periodsOverlap } from '../../src/server/domain/entities/information-history';

describe('information history periods', () => {
  it('終了日は両端を含み、境界日は前後どちらの期間とも重複しない', () => {
    const first = { validFrom: '2025-11-01', validTo: '2026-12-15' };
    const second = { validFrom: '2026-12-16', validTo: null };
    expect(periodsOverlap(first, second)).toBe(false);
  });

  it('同じ開始日は重複とみなす', () => {
    expect(periodsOverlap(
      { validFrom: '2026-12-15', validTo: '2026-12-31' },
      { validFrom: '2026-12-15', validTo: null },
    )).toBe(true);
  });

  it('終了日未設定の期間は未来まで続く', () => {
    expect(periodsOverlap(
      { validFrom: '2025-01-01', validTo: null },
      { validFrom: '2030-01-01', validTo: '2030-12-31' },
    )).toBe(true);
  });

  it('2026-12-15 と 16 の境界で正しい状態になる', () => {
    expect(historyStatus({ validFrom: '2025-11-01', validTo: '2026-12-15' }, '2026-12-15')).toBe('active');
    expect(historyStatus({ validFrom: '2025-11-01', validTo: '2026-12-15' }, '2026-12-16')).toBe('ended');
    expect(historyStatus({ validFrom: '2026-12-16', validTo: null }, '2026-12-15')).toBe('scheduled');
    expect(historyStatus({ validFrom: '2026-12-16', validTo: null }, '2026-12-16')).toBe('active');
  });
});

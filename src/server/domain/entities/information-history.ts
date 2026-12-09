/** 適用期間の判定（両端を含む。終了日nullは期限なし）。 */
export interface PeriodRange {
  validFrom: string;
  validTo: string | null;
}

const OPEN_END = '9999-12-31';

export function periodsOverlap(a: PeriodRange, b: PeriodRange): boolean {
  const aEnd = a.validTo ?? OPEN_END;
  const bEnd = b.validTo ?? OPEN_END;
  return a.validFrom <= bEnd && b.validFrom <= aEnd;
}

export function historyStatus(
  range: PeriodRange,
  targetDate: string,
): 'active' | 'scheduled' | 'ended' {
  if (range.validFrom > targetDate) return 'scheduled';
  if (range.validTo !== null && range.validTo < targetDate) return 'ended';
  return 'active';
}

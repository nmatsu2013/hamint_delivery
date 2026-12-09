import { MONTH_END_CLOSING_DAY } from './status.js';
import { ValidationError } from '../errors/domain.error.js';

export interface BillingPeriod {
  from: string;
  to: string;
  closingDate: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatYmd(year: number, monthIndexZeroBased: number, day: number): string {
  return `${year}-${pad2(monthIndexZeroBased + 1)}-${pad2(day)}`;
}

/**
 * 対象月（YYYY-MM）と締め日から締め期間を算出する。
 * - closingDay === 31（月末締め）：対象月の 1 日〜末日
 * - それ以外（例 20）：前月 (closingDay + 1) 日〜対象月 closingDay 日
 */
export function calculateBillingPeriod(billingMonth: string, closingDay: number): BillingPeriod {
  if (!/^\d{4}-\d{2}$/.test(billingMonth)) {
    throw new ValidationError('請求対象月は YYYY-MM 形式で入力してください', { billingMonth });
  }
  if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
    throw new ValidationError('締め日は 1〜31 の整数である必要があります', { closingDay });
  }

  const [yearStr, monthStr] = billingMonth.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const daysInTargetMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  if (closingDay === MONTH_END_CLOSING_DAY) {
    const from = formatYmd(year, monthIndex, 1);
    const to = formatYmd(year, monthIndex, daysInTargetMonth);
    return { from, to, closingDate: to };
  }

  const toDay = Math.min(closingDay, daysInTargetMonth);
  const to = formatYmd(year, monthIndex, toDay);

  const prevMonthFirst = new Date(Date.UTC(year, monthIndex - 1, 1));
  const prevYear = prevMonthFirst.getUTCFullYear();
  const prevMonthIndex = prevMonthFirst.getUTCMonth();
  const daysInPrevMonth = new Date(Date.UTC(prevYear, prevMonthIndex + 1, 0)).getUTCDate();

  const from =
    closingDay >= daysInPrevMonth
      ? formatYmd(year, monthIndex, 1)
      : formatYmd(prevYear, prevMonthIndex, closingDay + 1);

  return { from, to, closingDate: to };
}

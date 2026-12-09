import { describe, expect, it } from 'vitest';
import { canTransitionPaymentStatus, PAYMENT_STATUS, type PaymentStatus } from '../../src/server/domain/entities/status.js';

describe('payment status transitions', () => {
  const allowed: Array<[PaymentStatus, PaymentStatus]> = [
    ['unpaid','hold_info_required'], ['unpaid','hold_normal'], ['unpaid','paid'],
    ['hold_info_required','hold_normal'], ['hold_info_required','paid'], ['hold_normal','paid'],
  ];
  const denied: Array<[PaymentStatus, PaymentStatus]> = [
    ['hold_info_required','unpaid'], ['hold_normal','unpaid'], ['hold_normal','hold_info_required'],
    ['paid','unpaid'], ['paid','hold_info_required'], ['paid','hold_normal'],
  ];
  it.each(allowed)('allows %s -> %s', (from, to) => expect(canTransitionPaymentStatus(from, to)).toBe(true));
  it.each(denied)('denies %s -> %s', (from, to) => expect(canTransitionPaymentStatus(from, to)).toBe(false));
  it('defines four statuses', () => expect(Object.values(PAYMENT_STATUS)).toHaveLength(4));
});

import { describe, expect, it } from 'vitest';
import { canTransitionPaymentStatus, PAYMENT_STATUS, type PaymentStatus } from '../../src/server/domain/entities/status.js';

describe('payment status transitions', () => {
  const allowed: Array<[PaymentStatus, PaymentStatus]> = [
    ['unpaid','notified'], ['unpaid','hold_info_required'], ['unpaid','hold_normal'], ['unpaid','paid'], ['unpaid','cancelled'],
    ['notified','hold_info_required'], ['notified','hold_normal'], ['notified','paid'],
    ['hold_info_required','hold_normal'], ['hold_info_required','paid'], ['hold_normal','hold_info_required'], ['hold_normal','paid'],
    ['cancelled','unpaid'],
  ];
  const denied: Array<[PaymentStatus, PaymentStatus]> = [
    ['hold_info_required','unpaid'], ['hold_normal','unpaid'],
    ['paid','unpaid'], ['paid','notified'], ['paid','hold_info_required'], ['paid','hold_normal'], ['paid','cancelled'],
  ];
  it.each(allowed)('allows %s -> %s', (from, to) => expect(canTransitionPaymentStatus(from, to)).toBe(true));
  it.each(denied)('denies %s -> %s', (from, to) => expect(canTransitionPaymentStatus(from, to)).toBe(false));
  it('defines six statuses', () => expect(Object.values(PAYMENT_STATUS)).toHaveLength(6));
});

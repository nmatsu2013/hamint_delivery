import { describe, expect, it } from 'vitest';
import { isAssignmentActiveOn } from '../../src/server/domain/entities/billing-hierarchy.entity';

describe('請求先割当の有効期間解決', () => {
  const base = { validFrom: '2026-01-01', validTo: '2026-12-31', isActive: true };

  it('期間内は有効', () => {
    expect(isAssignmentActiveOn(base, '2026-06-15')).toBe(true);
    expect(isAssignmentActiveOn(base, '2026-01-01')).toBe(true);
    expect(isAssignmentActiveOn(base, '2026-12-31')).toBe(true);
  });

  it('期間外は無効', () => {
    expect(isAssignmentActiveOn(base, '2025-12-31')).toBe(false);
    expect(isAssignmentActiveOn(base, '2027-01-01')).toBe(false);
    expect(isAssignmentActiveOn({ ...base, validTo: null }, '2030-01-01')).toBe(true);
  });

  it('無効化された割当は対象日でも無効', () => {
    expect(isAssignmentActiveOn({ ...base, isActive: false }, '2026-06-15')).toBe(false);
  });
});

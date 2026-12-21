import { describe, expect, it, vi } from 'vitest';
import { PgSalesOrderRepository } from '../../src/server/repository/pg-sales-order.repository';

describe('受注番号の全体通番', () => {
  it('DB sequenceの値をそのまま受付番号として取得する', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ reception_no: '42' }] });
    const repo = new PgSalesOrderRepository({ query } as never);
    await expect(repo.allocateReceptionNo()).resolves.toBe(42);
    expect(query).toHaveBeenCalledWith(`select nextval('sales_order_reception_seq') as reception_no`);
  });

  it('受付番号は日付ではなく6桁の全体通番で受注番号を作る', async () => {
    const query = vi.fn();
    const repo = new PgSalesOrderRepository({ query } as never);
    await expect(
      repo.generateOrderNo(new Date('2026-12-15T00:00:00Z'), 42),
    ).resolves.toBe('so261215-000042');
    expect(query).not.toHaveBeenCalled();
  });
});

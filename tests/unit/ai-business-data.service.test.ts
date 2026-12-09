import { describe, expect, it } from 'vitest';
import { validateReadOnlySql } from '../../src/server/service/ai-business-data.service.js';

describe('AI business database query validation', () => {
  it('allows sales order count queries', () => {
    expect(validateReadOnlySql(`select count(*) as count from sales_orders where status=$1`))
      .toBe(`select count(*) as count from sales_orders where status=$1`);
  });

  it('allows read-only CTE queries over business tables', () => {
    const sql = `with completed as (select id from sales_orders where status=$1) select count(*) from completed`;
    expect(validateReadOnlySql(sql)).toBe(sql);
  });

  it.each([
    `update sales_orders set status='完了'`,
    `delete from sales_orders`,
    `select * from app_users`,
    `select * from information_schema.columns`,
    `select * from sales_orders; select * from customers`,
  ])('rejects unsafe SQL: %s', (sql) => {
    expect(() => validateReadOnlySql(sql)).toThrow();
  });
});

-- 受注明細の単価由来に「製品の新価格」を追加する。
BEGIN;

ALTER TABLE sales_order_lines DROP CONSTRAINT IF EXISTS sales_order_lines_price_source_check;
ALTER TABLE sales_order_lines ADD CONSTRAINT sales_order_lines_price_source_check
  CHECK (
    price_source IS NULL
    OR price_source IN (
      'customer_price',
      'discount_rate',
      'product_new_price',
      'standard',
      'manual',
      'adjustment'
    )
  );

COMMIT;

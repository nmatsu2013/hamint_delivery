-- 製品台帳の別シートにある送料・値引きを受注明細として扱う。
BEGIN;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS order_line_type text NOT NULL DEFAULT 'product';
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS adjustment_unit_price numeric;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_order_line_type_check
    CHECK (order_line_type IN ('product', 'shipping', 'discount'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_adjustment_price_check
    CHECK (
      (order_line_type = 'product' AND adjustment_unit_price IS NULL)
      OR (order_line_type = 'shipping' AND adjustment_unit_price >= 0)
      OR (order_line_type = 'discount' AND adjustment_unit_price <= 0)
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE sales_order_lines
  ADD COLUMN IF NOT EXISTS order_line_type text NOT NULL DEFAULT 'product';
DO $$ BEGIN
  ALTER TABLE sales_order_lines ADD CONSTRAINT sales_order_lines_order_line_type_check
    CHECK (order_line_type IN ('product', 'shipping', 'discount'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE sales_order_lines DROP CONSTRAINT IF EXISTS sales_order_lines_unit_price_check;
ALTER TABLE sales_order_lines ADD CONSTRAINT sales_order_lines_unit_price_check
  CHECK (
    (order_line_type = 'discount' AND unit_price <= 0)
    OR (order_line_type IN ('product', 'shipping') AND unit_price >= 0)
  );

ALTER TABLE sales_order_lines DROP CONSTRAINT IF EXISTS sales_order_lines_price_source_check;
ALTER TABLE sales_order_lines ADD CONSTRAINT sales_order_lines_price_source_check
  CHECK (price_source IS NULL OR price_source IN ('customer_price','discount_rate','standard','manual','adjustment'));

-- 値引き明細は請求明細にも負額で引き継ぐ。
ALTER TABLE invoice_lines DROP CONSTRAINT IF EXISTS invoice_lines_amount_check;

CREATE INDEX IF NOT EXISTS products_order_line_type_idx
  ON products (order_line_type, product_code) WHERE is_active;

COMMIT;

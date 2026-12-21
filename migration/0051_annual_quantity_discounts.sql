BEGIN;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS annual_discount_eligible boolean NOT NULL DEFAULT false;

UPDATE products
SET annual_discount_eligible = (
  lower(coalesce(product_name, '') || ' ' || coalesce(product_name_en, '')) LIKE '%fiora thread%'
  AND lower(coalesce(product_name, '') || ' ' || coalesce(product_name_en, '')) NOT LIKE '%mono%'
  AND (
    lower(coalesce(product_name, '') || ' ' || coalesce(product_name_en, '')) LIKE '%cog%'
    OR lower(coalesce(product_name, '') || ' ' || coalesce(product_name_en, '')) LIKE '%volumizing thread%'
    OR lower(coalesce(product_name, '') || ' ' || coalesce(product_name_en, '')) LIKE '%multi 7%'
    OR lower(coalesce(product_name, '') || ' ' || coalesce(product_name_en, '')) LIKE '%multi7%'
    OR lower(coalesce(product_name, '') || ' ' || coalesce(product_name_en, '')) LIKE '%thread-est%'
    OR lower(coalesce(product_name, '') || ' ' || coalesce(product_name_en, '')) LIKE '%thread-art%'
  )
);

CREATE TABLE IF NOT EXISTS annual_quantity_discount_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id),
  product_id uuid NOT NULL REFERENCES products(id),
  rank char(1) NOT NULL CHECK (rank IN ('A','B','C','D','E','F','G')),
  discount_per_piece numeric(12,2) NOT NULL CHECK (discount_per_piece >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid
);

CREATE UNIQUE INDEX IF NOT EXISTS annual_quantity_discount_settings_active_unique
  ON annual_quantity_discount_settings (customer_id, product_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS annual_quantity_discount_settings_customer_idx
  ON annual_quantity_discount_settings (customer_id) WHERE is_active;

DROP TRIGGER IF EXISTS annual_quantity_discount_settings_set_updated_at
  ON annual_quantity_discount_settings;
CREATE TRIGGER annual_quantity_discount_settings_set_updated_at
  BEFORE UPDATE ON annual_quantity_discount_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE invoice_lines
  ADD COLUMN IF NOT EXISTS annual_discount_rank char(1),
  ADD COLUMN IF NOT EXISTS annual_discount_per_piece numeric(12,2),
  ADD COLUMN IF NOT EXISTS annual_discount_amount numeric(14,2);

DROP TABLE IF EXISTS customer_prices;
DROP TABLE IF EXISTS customer_discount_rates;

COMMIT;

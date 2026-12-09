-- 製品台帳（help/doc/製品台帳.xlsx）の業務項目を製品マスタへ保持する。
BEGIN;

ALTER TABLE products ADD COLUMN IF NOT EXISTS classification_2 text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS ledger_product_no text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS new_price numeric CHECK (new_price IS NULL OR new_price >= 0);
ALTER TABLE products ADD COLUMN IF NOT EXISTS ledger_unit_price numeric CHECK (ledger_unit_price IS NULL OR ledger_unit_price >= 0);
ALTER TABLE products ADD COLUMN IF NOT EXISTS shipping_fee_note text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS product_spec text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS usp_needle text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS thread_length text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS shelf_life text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS english_unit text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS pieces_per_unit integer CHECK (pieces_per_unit IS NULL OR pieces_per_unit >= 0);
ALTER TABLE products ADD COLUMN IF NOT EXISTS price_note text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS quantity_discount text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS packaging_note text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS manufacturer text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS annual_quantity_discount text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS reference_price numeric CHECK (reference_price IS NULL OR reference_price >= 0);
ALTER TABLE products ADD COLUMN IF NOT EXISTS old_shipping_fee_note text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS revised_shipping_fee_note text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS alternate_product_name_en text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS revised_product_no text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS annual_quantity_code text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS ledger_source_row integer;

CREATE INDEX IF NOT EXISTS products_ledger_product_no_idx ON products (ledger_product_no);
CREATE INDEX IF NOT EXISTS products_revised_product_no_idx ON products (revised_product_no);

COMMIT;

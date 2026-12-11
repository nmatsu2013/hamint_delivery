-- ルラ美容クリニック（C001）の顧客別価格を、製品の「新価格」から登録する。
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM customers
    WHERE customer_code = 'C001'
      AND is_active
  ) THEN
    RAISE EXCEPTION '有効な顧客 C001 が見つかりません';
  END IF;
END
$$;

INSERT INTO customer_prices (
  customer_id,
  product_id,
  unit_price,
  currency,
  tax_type,
  valid_from,
  valid_to,
  is_active
)
SELECT
  customer.id,
  product.id,
  product.new_price,
  'JPY',
  'なし',
  DATE '2026-12-11',
  DATE '2099-12-31',
  true
FROM customers customer
CROSS JOIN products product
WHERE customer.customer_code = 'C001'
  AND customer.is_active
  AND product.is_active
  AND product.new_price IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM customer_prices existing
    WHERE existing.customer_id = customer.id
      AND existing.product_id = product.id
      AND daterange(existing.valid_from, existing.valid_to, '[]')
          && daterange(DATE '2026-12-11', DATE '2099-12-31', '[]')
  );

COMMIT;

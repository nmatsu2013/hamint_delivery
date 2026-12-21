BEGIN;

-- The previous production build may remain live briefly after migration 0051.
-- Empty read-only views keep its price lookup from failing while containing no
-- customer-specific prices. The new build does not expose or query these names.
CREATE OR REPLACE VIEW customer_prices AS
SELECT
  NULL::uuid AS id,
  NULL::uuid AS customer_id,
  NULL::uuid AS product_id,
  NULL::numeric AS unit_price,
  NULL::char(3) AS currency,
  NULL::text AS tax_type,
  NULL::date AS valid_from,
  NULL::date AS valid_to,
  NULL::boolean AS is_active,
  NULL::timestamptz AS created_at,
  NULL::timestamptz AS updated_at,
  NULL::uuid AS created_by,
  NULL::uuid AS updated_by
WHERE false;

CREATE OR REPLACE VIEW customer_discount_rates AS
SELECT
  NULL::uuid AS id,
  NULL::uuid AS customer_id,
  NULL::numeric(5,2) AS discount_rate,
  NULL::date AS valid_from,
  NULL::date AS valid_to,
  NULL::text AS note,
  NULL::boolean AS is_active,
  NULL::timestamptz AS created_at,
  NULL::timestamptz AS updated_at,
  NULL::uuid AS created_by,
  NULL::uuid AS updated_by
WHERE false;

COMMIT;

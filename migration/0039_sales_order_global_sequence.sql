-- 受注番号を受付順の全体通番にする（GAP-03）
BEGIN;

CREATE SEQUENCE IF NOT EXISTS sales_order_reception_seq;

ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS reception_no bigint;

WITH numbered AS (
    SELECT id, row_number() OVER (ORDER BY created_at ASC, id ASC) AS reception_no
    FROM sales_orders
)
UPDATE sales_orders so
SET reception_no = n.reception_no
FROM numbered n
WHERE so.id = n.id AND so.reception_no IS NULL;

SELECT setval(
    'sales_order_reception_seq',
    COALESCE((SELECT max(reception_no) FROM sales_orders), 0) + 1,
    false
);

ALTER TABLE sales_orders ALTER COLUMN reception_no SET NOT NULL;
ALTER TABLE sales_orders
    ADD CONSTRAINT sales_orders_reception_no_unique UNIQUE (reception_no);
ALTER TABLE sales_orders
    ADD CONSTRAINT sales_orders_reception_no_positive CHECK (reception_no > 0);

CREATE INDEX IF NOT EXISTS sales_orders_reception_no_idx
    ON sales_orders (reception_no);

COMMIT;

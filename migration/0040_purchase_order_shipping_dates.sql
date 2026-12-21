-- 納期予定日・納期確定日の分離（GAP-04）と発注取消理由（GAP-05）
BEGIN;

ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS scheduled_ship_date date;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS confirmed_ship_date date;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS cancel_reason text;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;

UPDATE purchase_orders
SET scheduled_ship_date = promised_date
WHERE scheduled_ship_date IS NULL AND promised_date IS NOT NULL;

ALTER TABLE purchase_orders
    ADD CONSTRAINT purchase_orders_confirmed_ship_after_ordered
    CHECK (confirmed_ship_date IS NULL OR ordered_date IS NULL OR confirmed_ship_date >= ordered_date);

-- 既存の顧客希望納期を経過メモへ1回だけ移行する。
INSERT INTO order_status_notes (id, sales_order_id, noted_on, content, is_active)
SELECT
    gen_random_uuid(),
    so.id,
    so.requested_date,
    '[移行] 顧客希望納期: ' || to_char(so.requested_date, 'YYYY-MM-DD'),
    true
FROM sales_orders so
WHERE so.requested_date IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM order_status_notes n
      WHERE n.sales_order_id = so.id
        AND n.content = '[移行] 顧客希望納期: ' || to_char(so.requested_date, 'YYYY-MM-DD')
  );

COMMIT;

-- 受注登録の冪等性（AI受注フローで必須、手動フローは後方互換のため任意）
ALTER TABLE sales_orders
  ADD COLUMN IF NOT EXISTS idempotency_key uuid,
  ADD COLUMN IF NOT EXISTS idempotency_actor_id uuid,
  ADD COLUMN IF NOT EXISTS idempotency_request_hash char(64);

CREATE UNIQUE INDEX IF NOT EXISTS sales_orders_idempotency_actor_key_uq
  ON sales_orders (idempotency_actor_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

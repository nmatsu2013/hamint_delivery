BEGIN;

-- billing_cycle 追加前から締め日が登録されていた既存顧客を月締めへ移行する。
-- これにより月締め請求画面の顧客候補に正しく表示される。
UPDATE customers
SET billing_cycle = 'monthly',
    updated_at = now()
WHERE is_active
  AND closing_day IS NOT NULL
  AND billing_cycle = 'per_order';

COMMIT;

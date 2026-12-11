-- 過去データで親受注に保存された明細用ラベル「輸送中」を正式値へ統一する。
BEGIN;

UPDATE sales_orders
SET status = '輸入・輸送中', updated_at = now()
WHERE status = '輸送中';

COMMIT;

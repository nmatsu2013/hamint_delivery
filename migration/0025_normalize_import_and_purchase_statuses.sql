-- 過去データの状態名を、現在の正式な画面表示値へ統一する。
BEGIN;

UPDATE import_applications
SET status = '承認', updated_at = now()
WHERE status = '確認済';

UPDATE purchase_orders
SET status = '配達中', updated_at = now()
WHERE status IN ('輸送中', '郵送中');

COMMIT;

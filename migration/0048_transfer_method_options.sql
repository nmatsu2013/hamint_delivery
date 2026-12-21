-- 入金方法を選択式で管理するための初期値。
BEGIN;

INSERT INTO option_values (list_key, value, code, note, sort_order, is_active)
VALUES ('TransferMethod', '銀行振込', 'bank_transfer', '入金登録時の振り込み方法', 1, true)
ON CONFLICT (list_key, value) DO UPDATE
SET is_active = true,
    sort_order = EXCLUDED.sort_order,
    code = COALESCE(option_values.code, EXCLUDED.code),
    note = COALESCE(option_values.note, EXCLUDED.note),
    updated_at = now();

COMMIT;

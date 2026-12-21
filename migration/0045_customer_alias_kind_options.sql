-- 顧客名称の名称種別コードと、画面に表示する用途をマスタ化する。
BEGIN;

INSERT INTO option_values
  (list_key, code, value, sort_order, note, is_active)
VALUES
  ('customer_alias_kind', 'ja',       '正式な日本語名',                         1, '顧客の正式な日本語名称', true),
  ('customer_alias_kind', 'kana',     'カナ表記',                              2, '顧客名称のカナ表記', true),
  ('customer_alias_kind', 'en',       '正式な英語名',                           3, '顧客の正式な英語名称', true),
  ('customer_alias_kind', 'transfer', '振込名義',                              4, '入金照合に使用する振込名義', true),
  ('customer_alias_kind', 'variant',  '略称、旧名称、表記ゆれなど上記以外の別名', 5, '検索に使用するその他の名称', true)
ON CONFLICT (list_key, code) WHERE code IS NOT NULL
DO UPDATE SET
  value = EXCLUDED.value,
  sort_order = EXCLUDED.sort_order,
  note = EXCLUDED.note,
  is_active = true,
  updated_at = now();

COMMIT;

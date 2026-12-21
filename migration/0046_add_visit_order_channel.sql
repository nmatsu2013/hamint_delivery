-- 追加要望 A-7: 受注方法に「訪問」を追加する。
INSERT INTO option_values (list_key, value, code, note, sort_order, is_active)
SELECT 'order_channel', '訪問', 'visit', '訪問で受け付けた注文', 4, true
WHERE NOT EXISTS (
  SELECT 1 FROM option_values
  WHERE list_key = 'order_channel' AND value = '訪問'
);

-- 配送・入金済みでも、輸入確認または通関が未完了の受注は完了扱いにしない。
BEGIN;

WITH affected_orders AS (
  SELECT DISTINCT so.id
  FROM sales_orders so
  JOIN sales_order_lines sol ON sol.sales_order_id = so.id AND sol.is_active
  JOIN purchase_order_lines pol ON pol.sales_order_line_id = sol.id AND pol.is_active
  JOIN purchase_orders po ON po.id = pol.purchase_order_id AND po.is_active
  LEFT JOIN import_applications ia ON ia.purchase_order_id = po.id AND ia.is_active
  WHERE so.is_active
    AND so.status = '完了'
    AND (
      ia.id IS NULL
      OR ia.mhlw_status <> '確認済（許可証受領）'
      OR ia.customs_status <> '通関済'
    )
)
UPDATE sales_order_lines sol
SET line_status = '出荷済', updated_at = now()
WHERE sol.sales_order_id IN (SELECT id FROM affected_orders)
  AND sol.line_status = '完了';

WITH affected_orders AS (
  SELECT DISTINCT so.id
  FROM sales_orders so
  JOIN sales_order_lines sol ON sol.sales_order_id = so.id AND sol.is_active
  JOIN purchase_order_lines pol ON pol.sales_order_line_id = sol.id AND pol.is_active
  JOIN purchase_orders po ON po.id = pol.purchase_order_id AND po.is_active
  LEFT JOIN import_applications ia ON ia.purchase_order_id = po.id AND ia.is_active
  WHERE so.is_active
    AND so.status = '完了'
    AND (
      ia.id IS NULL
      OR ia.mhlw_status <> '確認済（許可証受領）'
      OR ia.customs_status <> '通関済'
    )
)
UPDATE sales_orders so
SET status = '輸入・輸送中', updated_at = now()
WHERE so.id IN (SELECT id FROM affected_orders);

COMMIT;

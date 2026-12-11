-- 配達完了済みなのに輸入確認・通関が未完了の既存データを補正する。
BEGIN;

WITH delivered_imports AS (
  SELECT ia.id,
         MIN(COALESCE(domestic.delivered_date, international.delivered_date)) AS delivered_date
  FROM import_applications ia
  JOIN purchase_orders po ON po.id = ia.purchase_order_id AND po.is_active
  JOIN purchase_order_lines pol ON pol.purchase_order_id = po.id AND pol.is_active
  JOIN sales_order_lines sol ON sol.id = pol.sales_order_line_id AND sol.is_active
  LEFT JOIN shipments domestic
    ON domestic.sales_order_id = sol.sales_order_id
   AND domestic.is_active
   AND domestic.delivered_date IS NOT NULL
  LEFT JOIN shipments international
    ON international.purchase_order_id = po.id
   AND international.is_active
   AND international.delivered_date IS NOT NULL
  WHERE ia.is_active
    AND (domestic.id IS NOT NULL OR international.id IS NOT NULL)
  GROUP BY ia.id
)
UPDATE import_applications ia
SET status = '承認',
    confirmed_date = COALESCE(ia.confirmed_date, delivered_imports.delivered_date),
    mhlw_status = '確認済（許可証受領）',
    permit_returned_date = COALESCE(ia.permit_returned_date, delivered_imports.delivered_date),
    customs_status = '通関済',
    import_permit_date = COALESCE(ia.import_permit_date, delivered_imports.delivered_date),
    updated_at = now()
FROM delivered_imports
WHERE ia.id = delivered_imports.id
  AND (
    ia.status <> '承認'
    OR ia.mhlw_status IS DISTINCT FROM '確認済（許可証受領）'
    OR ia.customs_status IS DISTINCT FROM '通関済'
    OR ia.import_permit_date IS NULL
  );

-- 入金・出荷・輸入通関がすべて完了した受注は、親子の状態も完了へ揃える。
WITH completable_orders AS (
  SELECT so.id
  FROM sales_orders so
  WHERE so.is_active
    AND EXISTS (
      SELECT 1 FROM shipments sh
      WHERE sh.sales_order_id = so.id AND sh.is_active AND sh.delivered_date IS NOT NULL
    )
    AND EXISTS (
      SELECT 1
      FROM invoice_lines il
      JOIN sales_order_lines sol ON sol.id = il.sales_order_line_id
      JOIN invoices inv ON inv.id = il.invoice_id AND inv.is_active
      WHERE sol.sales_order_id = so.id AND inv.status = '入金済'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM invoice_lines il
      JOIN sales_order_lines sol ON sol.id = il.sales_order_line_id
      JOIN invoices inv ON inv.id = il.invoice_id AND inv.is_active
      WHERE sol.sales_order_id = so.id AND inv.status <> '入金済'
    )
    AND NOT EXISTS (
      SELECT 1 FROM sales_order_lines sol
      WHERE sol.sales_order_id = so.id AND sol.is_active
        AND sol.line_status NOT IN ('出荷済', '完了', '取消')
    )
    AND NOT EXISTS (
      SELECT 1
      FROM sales_order_lines sol
      JOIN purchase_order_lines pol ON pol.sales_order_line_id = sol.id AND pol.is_active
      JOIN purchase_orders po ON po.id = pol.purchase_order_id AND po.is_active
      LEFT JOIN import_applications ia ON ia.purchase_order_id = po.id AND ia.is_active
      WHERE sol.sales_order_id = so.id AND sol.is_active
        AND (ia.id IS NULL OR ia.mhlw_status <> '確認済（許可証受領）' OR ia.customs_status <> '通関済')
    )
)
UPDATE sales_order_lines sol
SET line_status = '完了', updated_at = now()
WHERE sol.sales_order_id IN (SELECT id FROM completable_orders)
  AND sol.is_active AND sol.line_status <> '取消';

WITH completable_orders AS (
  SELECT DISTINCT so.id
  FROM sales_orders so
  JOIN sales_order_lines sol ON sol.sales_order_id = so.id AND sol.is_active
  WHERE so.is_active
    AND sol.line_status = '完了'
    AND NOT EXISTS (
      SELECT 1 FROM sales_order_lines remaining
      WHERE remaining.sales_order_id = so.id AND remaining.is_active
        AND remaining.line_status NOT IN ('完了', '取消')
    )
)
UPDATE sales_orders so
SET status = '完了', updated_at = now()
WHERE so.id IN (SELECT id FROM completable_orders);

COMMIT;

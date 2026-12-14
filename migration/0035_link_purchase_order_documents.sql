-- 発注書帳票を元発注・受注へ紐付ける。
BEGIN;

ALTER TABLE purchase_order_documents
  ADD COLUMN IF NOT EXISTS source_purchase_order_id uuid REFERENCES purchase_orders(id),
  ADD COLUMN IF NOT EXISTS sales_order_id uuid REFERENCES sales_orders(id);

CREATE INDEX IF NOT EXISTS purchase_order_documents_source_purchase_order_idx
  ON purchase_order_documents (source_purchase_order_id);
CREATE INDEX IF NOT EXISTS purchase_order_documents_sales_order_idx
  ON purchase_order_documents (sales_order_id);

-- 既存帳票は、仕入先・発注日・通貨が一致する元発注が一意に近いものから補完する。
WITH candidates AS (
  SELECT d.id AS document_id, po.id AS purchase_order_id, so.id AS sales_order_id,
         c.clinic_name, ca.recipient, ca.postal_code, ca.address, ca.tel,
         row_number() OVER (PARTITION BY d.id ORDER BY po.created_at DESC) AS row_no
  FROM purchase_order_documents d
  JOIN suppliers s
    ON lower(d.supplier_name) IN (
      lower(s.supplier_name),
      lower(coalesce(s.supplier_name_en, '')),
      lower(coalesce(s.supplier_name_kr, ''))
    )
  JOIN purchase_orders po
    ON po.supplier_id = s.id
   AND po.ordered_date = d.order_date
   AND po.currency = d.currency
   AND po.is_active
  JOIN purchase_order_lines pol
    ON pol.purchase_order_id = po.id AND pol.is_active AND pol.sales_order_line_id IS NOT NULL
  JOIN sales_order_lines sol
    ON sol.id = pol.sales_order_line_id AND sol.is_active
  JOIN sales_orders so ON so.id = sol.sales_order_id AND so.is_active
  JOIN customers c ON c.id = so.customer_id AND c.is_active
  JOIN customer_addresses ca ON ca.id = so.ship_to_id AND ca.is_active
  WHERE d.source_purchase_order_id IS NULL AND d.is_active
)
UPDATE purchase_order_documents d
SET source_purchase_order_id = c.purchase_order_id,
    sales_order_id = c.sales_order_id,
    recipient_company = coalesce(d.recipient_company, c.clinic_name),
    recipient_name = coalesce(d.recipient_name, c.recipient),
    recipient_address = coalesce(d.recipient_address, '〒' || c.postal_code || ' ' || c.address),
    recipient_tel = coalesce(d.recipient_tel, c.tel)
FROM candidates c
WHERE d.id = c.document_id AND c.row_no = 1;

COMMIT;

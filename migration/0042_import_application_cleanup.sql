-- 輸入画面の残課題：申告番号の完全削除、輸送業者、費用メモ（GAP-07）
BEGIN;

-- 申告番号の値を削除前に監査用テーブルへ退避する。
CREATE TABLE IF NOT EXISTS import_application_declaration_backup (
    application_id uuid PRIMARY KEY,
    declaration_no text NOT NULL,
    backed_up_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO import_application_declaration_backup (application_id, declaration_no)
SELECT id, declaration_no
FROM import_applications
WHERE declaration_no IS NOT NULL AND btrim(declaration_no) <> ''
ON CONFLICT (application_id) DO NOTHING;

ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS carrier text;
ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS cost_note text;

-- v_order_management は import_applications.* を展開しており declaration_no に依存するため、
-- 列削除前にビューを外し、削除後に最新定義（0006）で再作成する。
DROP VIEW IF EXISTS v_order_management;
ALTER TABLE import_applications DROP COLUMN IF EXISTS declaration_no;

CREATE OR REPLACE VIEW v_order_management WITH (security_invoker = true) AS
SELECT
  sol.id AS sales_order_line_id, so.id AS sales_order_id, inv.invoice_no, inv.document_url AS invoice_url,
  c.customer_symbol, c.clinic_name, so.sales_rep, p.product_name, sol.quantity, sol.order_unit,
  sol.piece_qty, so.billing_note, sol.product_note, sol.stock_check_status, so.order_date, so.order_channel,
  inv.sent_date AS invoice_sent_date, inv.send_method AS invoice_send_method,
  inv.sent_date + 7 AS payment_alert_date, inv.due_date, c.transfer_name,
  inv.amount AS invoice_amount, inv.payment_notified_date, pay.paid_date,
  po.ordered_date AS po_ordered_date, po.po_no, so.deal_type, po.box_status, po.packing_list_status,
  sh.carrier_booked_date, sh.carrier, sh.etd AS scheduled_ship_date, sh.shipped_date,
  sh.scheduled_delivery_date, ia.applied_date AS import_docs_sent_date, ia.mhlw_application_no,
  ia.confirmed_date AS import_docs_returned_date, ia.carrier_submitted_date, sh.bl_awb_no,
  sh.delivered_date, sh.note AS shipping_note, c.region, pay.paid_date + 21 AS paid_plus_21_date,
  so.order_date + 21 AS order_plus_21_date, p.product_code, po.payoneer_submitted_date, notes.status_notes,
  COALESCE(inv.payment_status, 'unpaid') AS payment_status,
  ia.mhlw_status, ia.customs_status, sh.internal_tracking_no,
  COALESCE(mhlw_opt.state_kind = 'irregular' OR customs_opt.state_kind = 'irregular', false) AS has_irregular
FROM sales_order_lines sol
JOIN sales_orders so ON so.id = sol.sales_order_id
JOIN customers c ON c.id = so.customer_id
JOIN products p ON p.id = sol.product_id
LEFT JOIN LATERAL (SELECT i.* FROM invoice_lines il JOIN invoices i ON i.id=il.invoice_id
  WHERE il.sales_order_line_id=sol.id AND il.is_active AND i.is_active ORDER BY i.invoice_date DESC,i.created_at DESC LIMIT 1) inv ON true
LEFT JOIN LATERAL (SELECT max(pm.paid_date) AS paid_date FROM payments pm WHERE pm.invoice_id=inv.id AND pm.is_active) pay ON true
LEFT JOIN LATERAL (SELECT o.* FROM purchase_order_lines pol JOIN purchase_orders o ON o.id=pol.purchase_order_id
  WHERE pol.sales_order_line_id=sol.id AND pol.is_active AND o.is_active ORDER BY o.ordered_date DESC,o.created_at DESC LIMIT 1) po ON true
LEFT JOIN LATERAL (SELECT s.* FROM shipments s WHERE s.purchase_order_id=po.id AND s.direction IN ('direct','international') AND s.is_active
  ORDER BY (s.direction='direct') DESC,s.created_at DESC LIMIT 1) sh ON true
LEFT JOIN LATERAL (SELECT a.* FROM import_applications a WHERE a.purchase_order_id=po.id AND a.is_active ORDER BY a.created_at DESC LIMIT 1) ia ON true
LEFT JOIN option_values mhlw_opt ON mhlw_opt.list_key='mhlw_status' AND mhlw_opt.value=ia.mhlw_status AND mhlw_opt.is_active
LEFT JOIN option_values customs_opt ON customs_opt.list_key='customs_status' AND customs_opt.value=ia.customs_status AND customs_opt.is_active
LEFT JOIN LATERAL (SELECT string_agg(to_char(n.noted_on,'MM/DD') || ' ' || n.content,E'\\n' ORDER BY n.noted_on,n.created_at) AS status_notes
  FROM order_status_notes n WHERE n.sales_order_id=so.id AND n.is_active) notes ON true
WHERE sol.is_active AND so.is_active;

CREATE INDEX IF NOT EXISTS import_applications_carrier_idx
    ON import_applications (carrier) WHERE is_active;

COMMIT;

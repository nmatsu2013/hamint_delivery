-- 2026-12-02 打ち合わせ反映（spec/1202_doc.md）
BEGIN;

ALTER TABLE option_values ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE option_values ADD COLUMN IF NOT EXISTS state_kind text;
DO $$ BEGIN
  ALTER TABLE option_values ADD CONSTRAINT option_values_state_kind_check
    CHECK (state_kind IS NULL OR state_kind IN ('progress', 'irregular', 'done'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS option_values_list_key_code_unique
  ON option_values (list_key, code) WHERE code IS NOT NULL;

INSERT INTO option_values (list_key, value, code, state_kind, sort_order)
VALUES
  ('mhlw_status','申請準備中','preparing','progress',1),
  ('mhlw_status','申請済','applied','progress',2),
  ('mhlw_status','差戻し','returned','irregular',3),
  ('mhlw_status','不備・再提出待ち','deficient','irregular',4),
  ('mhlw_status','再提出済','resubmitted','progress',5),
  ('mhlw_status','確認済（許可証受領）','confirmed','done',6),
  ('customs_status','未着手','not_started','progress',1),
  ('customs_status','許可証を通関部へ送付済','docs_sent','progress',2),
  ('customs_status','不備','deficient','irregular',3),
  ('customs_status','不許可','refused','irregular',4),
  ('customs_status','通関済','cleared','done',5),
  ('note_tag','急ぎ','urgent',NULL,1),
  ('note_tag','振込証明受領','transfer_proof',NULL,2),
  ('note_tag','入金前発注','prepaid_order',NULL,3),
  ('note_tag','差戻し・不備対応','irregular',NULL,4),
  ('note_tag','その他','other',NULL,9),
  ('order_channel','FAX','fax_v2',NULL,1),
  ('order_channel','LINE','line_v2',NULL,2),
  ('order_channel','メール','mail_v2',NULL,3)
ON CONFLICT (list_key, value) DO UPDATE SET
  code = EXCLUDED.code, state_kind = EXCLUDED.state_kind, sort_order = EXCLUDED.sort_order;
UPDATE option_values SET is_active = false
WHERE list_key = 'order_channel' AND value NOT IN ('FAX','LINE','メール');

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'unpaid';
DO $$ BEGIN
  ALTER TABLE invoices ADD CONSTRAINT invoices_payment_status_check
    CHECK (payment_status IN ('unpaid','hold_info_required','hold_normal','paid'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
UPDATE invoices SET payment_status = 'paid' WHERE status = '入金済' AND payment_status = 'unpaid';
CREATE INDEX IF NOT EXISTS invoices_payment_status_idx ON invoices (payment_status);

CREATE TABLE IF NOT EXISTS invoice_payment_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id uuid NOT NULL REFERENCES invoices(id),
  from_status text NOT NULL, to_status text NOT NULL, changed_on date NOT NULL,
  is_correction boolean NOT NULL DEFAULT false, note text, payment_import_row_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), created_by uuid
);
CREATE INDEX IF NOT EXISTS invoice_payment_status_history_invoice_idx
  ON invoice_payment_status_history (invoice_id, created_at);

CREATE TABLE IF NOT EXISTS customer_name_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid NOT NULL REFERENCES customers(id),
  alias text NOT NULL, alias_normalized text NOT NULL,
  alias_kind text NOT NULL CHECK (alias_kind IN ('ja','en','kana','variant','transfer')),
  is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid, updated_by uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS customer_name_aliases_unique
  ON customer_name_aliases (customer_id, alias_normalized) WHERE is_active;
CREATE INDEX IF NOT EXISTS customer_name_aliases_normalized_idx
  ON customer_name_aliases (alias_normalized) WHERE is_active;

CREATE TABLE IF NOT EXISTS payment_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), file_name text NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(), row_count integer NOT NULL CHECK (row_count >= 0), created_by uuid
);
CREATE TABLE IF NOT EXISTS payment_import_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES payment_import_batches(id),
  row_no integer NOT NULL CHECK (row_no > 0), transaction_date date, payer_name text NOT NULL,
  payer_name_normalized text NOT NULL, amount numeric NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL DEFAULT 'JPY', external_status text, raw jsonb NOT NULL,
  match_status text NOT NULL DEFAULT 'unmatched'
    CHECK (match_status IN ('unmatched','customer_matched','invoice_matched','applied','ignored')),
  matched_customer_id uuid REFERENCES customers(id), matched_invoice_id uuid REFERENCES invoices(id),
  applied_at timestamptz, applied_by uuid, UNIQUE (batch_id, row_no)
);
DO $$ BEGIN
  ALTER TABLE invoice_payment_status_history ADD CONSTRAINT invoice_payment_history_import_row_fk
    FOREIGN KEY (payment_import_row_id) REFERENCES payment_import_rows(id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS customer_discount_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid NOT NULL REFERENCES customers(id),
  discount_rate numeric(5,2) NOT NULL CHECK (discount_rate >= 0 AND discount_rate < 100),
  valid_from date NOT NULL, valid_to date NOT NULL, note text, is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, updated_by uuid,
  CONSTRAINT customer_discount_rates_valid_period CHECK (valid_to >= valid_from)
);
DO $$ BEGIN
  ALTER TABLE customer_discount_rates ADD CONSTRAINT customer_discount_rates_no_overlap
    EXCLUDE USING gist (customer_id WITH =, daterange(valid_from, valid_to, '[]') WITH &&) WHERE (is_active);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS list_unit_price numeric CHECK (list_unit_price >= 0);
ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS discount_rate numeric(5,2);
ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS price_source text;
DO $$ BEGIN
  ALTER TABLE sales_order_lines ADD CONSTRAINT sales_order_lines_price_source_check
    CHECK (price_source IS NULL OR price_source IN ('customer_price','discount_rate','standard','manual'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS mhlw_status text;
ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS permit_returned_date date;
ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS mhlw_note text;
ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS customs_status text;
ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS customs_note text;
UPDATE import_applications SET mhlw_status = CASE status
  WHEN '書類準備中' THEN '申請準備中' WHEN '申請済' THEN '申請済' WHEN '確認中' THEN '申請済'
  WHEN '承認' THEN '確認済（許可証受領）' WHEN '差戻し' THEN '差戻し' ELSE '申請準備中' END
WHERE mhlw_status IS NULL;
UPDATE import_applications SET customs_status = CASE
  WHEN import_permit_date IS NOT NULL THEN '通関済'
  WHEN carrier_submitted_date IS NOT NULL THEN '許可証を通関部へ送付済' ELSE '未着手' END
WHERE customs_status IS NULL;

ALTER TABLE shipments ADD COLUMN IF NOT EXISTS internal_tracking_no text;
CREATE INDEX IF NOT EXISTS shipments_bl_awb_no_idx ON shipments (bl_awb_no);
CREATE INDEX IF NOT EXISTS shipments_internal_tracking_no_idx ON shipments (internal_tracking_no);
CREATE INDEX IF NOT EXISTS shipments_scheduled_delivery_date_idx ON shipments (scheduled_delivery_date);
CREATE INDEX IF NOT EXISTS shipments_delivered_date_idx ON shipments (delivered_date);
ALTER TABLE order_status_notes ADD COLUMN IF NOT EXISTS tag text;
CREATE INDEX IF NOT EXISTS order_status_notes_tag_idx ON order_status_notes (tag) WHERE is_active;

CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), login_id text NOT NULL UNIQUE,
  display_name text NOT NULL, password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','office','sales')), is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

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
LEFT JOIN LATERAL (SELECT string_agg(to_char(n.noted_on,'MM/DD') || ' ' || n.content,E'\n' ORDER BY n.noted_on,n.created_at) AS status_notes
  FROM order_status_notes n WHERE n.sales_order_id=so.id AND n.is_active) notes ON true
WHERE sol.is_active AND so.is_active;

COMMIT;

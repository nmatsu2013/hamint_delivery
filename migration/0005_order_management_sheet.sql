-- オーダー管理表（spec/オーダー管理表項目のみ.xlsx）に合わせた拡張
-- ・選択肢マスタ（リスト）
-- ・見積（見積 / e-clinic見積）
-- ・受注〜配達の運用列（Sheet1 / 20日締め請求先）
-- ・韓国→クリニック直送（shipments.direction = 'direct'）
BEGIN;

-- =========================================================
-- 1. 選択肢マスタ（リストシート）
-- =========================================================
CREATE TABLE IF NOT EXISTS option_values (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    list_key text NOT NULL,
    value text NOT NULL,
    sort_order integer NOT NULL DEFAULT 0,
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT option_values_list_key_value_unique UNIQUE (list_key, value),
    CONSTRAINT option_values_value_not_blank CHECK (btrim(value) <> '' AND value <> '-')
);

-- =========================================================
-- 2. 顧客（記号・地域・振込名義・締め区分）
-- =========================================================
ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_symbol text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS region text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS transfer_name text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS billing_cycle text NOT NULL DEFAULT 'per_order';

ALTER TABLE customers
    ADD CONSTRAINT customers_billing_cycle_check
    CHECK (billing_cycle IN ('per_order', 'monthly'));

-- 月締めの顧客は締め日が必須（末締め = 31）
ALTER TABLE customers
    ADD CONSTRAINT customers_monthly_requires_closing_day
    CHECK (billing_cycle <> 'monthly' OR closing_day IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS customers_customer_symbol_unique
    ON customers (customer_symbol)
    WHERE customer_symbol IS NOT NULL AND is_active;

-- =========================================================
-- 3. 受注・受注明細
-- =========================================================
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS sales_rep text;       -- D 営業担当
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS order_channel text;   -- M 受注方法
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS deal_type text;       -- X 初回
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS billing_note text;    -- I 請求・輸入関係の備考

ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS order_unit text;          -- G 単位
ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS piece_qty integer;        -- H pcs / AQ 本数
ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS product_note text;        -- J 製品に関する備考
ALTER TABLE sales_order_lines ADD COLUMN IF NOT EXISTS stock_check_status text;  -- K 在庫確認 AWARD

ALTER TABLE sales_order_lines
    ADD CONSTRAINT sales_order_lines_piece_qty_check CHECK (piece_qty >= 0);

-- =========================================================
-- 4. 請求（送付管理・月締め・請求書リンク）
-- =========================================================
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_type text NOT NULL DEFAULT 'per_order';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS billing_month date;            -- 請求書（25年10月分）
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS closing_date date;             -- 締め切り
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS sent_date date;                -- N 請求書送付日
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS send_method text;              -- O 送付方法
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_notified_date date;    -- T 1回目入金通知日
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS document_url text;             -- A 請求書へのリンク

-- 送付前は期限（送付日 + 14日）が決まらない
ALTER TABLE invoices ALTER COLUMN due_date DROP NOT NULL;

ALTER TABLE invoices
    ADD CONSTRAINT invoices_invoice_type_check
    CHECK (invoice_type IN ('per_order', 'monthly'));

ALTER TABLE invoices
    ADD CONSTRAINT invoices_monthly_requires_billing_month
    CHECK (invoice_type <> 'monthly' OR billing_month IS NOT NULL);

ALTER TABLE invoices
    ADD CONSTRAINT invoices_billing_month_is_first_day
    CHECK (billing_month IS NULL OR billing_month = date_trunc('month', billing_month)::date);

CREATE UNIQUE INDEX IF NOT EXISTS invoices_monthly_unique_per_customer
    ON invoices (customer_id, billing_month)
    WHERE invoice_type = 'monthly' AND is_active;

-- =========================================================
-- 5. 発注・輸入申請（薬監）
-- =========================================================
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS box_status text;               -- Y 箱
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS packing_list_status text;      -- Z PL
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS payoneer_submitted_date date;  -- AS payoneer 提出日

ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS mhlw_application_no text;     -- AG 厚生局オンライン申請番号
ALTER TABLE import_applications ADD COLUMN IF NOT EXISTS carrier_submitted_date date;  -- AI 輸送業者へ薬監提出

-- =========================================================
-- 6. 輸送（直送の追加と運用列）
-- =========================================================
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS carrier_booked_date date;       -- AA 輸送業者予約日
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS scheduled_delivery_date date;   -- AE 配達予定日
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS note text;                      -- AL 配送に関する備考

-- create.sql のインライン CHECK は自動命名 shipments_direction_check
ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_direction_check;
ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_direction_reference;

ALTER TABLE shipments
    ADD CONSTRAINT shipments_direction_check
    CHECK (direction IN ('domestic', 'international', 'direct'));

ALTER TABLE shipments
    ADD CONSTRAINT shipments_direction_reference CHECK (
        (direction = 'domestic'
            AND sales_order_id IS NOT NULL
            AND ship_to_id IS NOT NULL
            AND purchase_order_id IS NULL)
        OR
        (direction = 'international'
            AND purchase_order_id IS NOT NULL
            AND sales_order_id IS NULL
            AND ship_to_id IS NULL)
        OR
        -- 韓国メーカーからクリニックへ国際宅配で直送
        (direction = 'direct'
            AND purchase_order_id IS NOT NULL
            AND sales_order_id IS NOT NULL
            AND ship_to_id IS NOT NULL)
    );

-- =========================================================
-- 7. 見積
-- =========================================================
CREATE TABLE IF NOT EXISTS quotations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_no text NOT NULL UNIQUE,
    customer_id uuid NOT NULL REFERENCES customers(id),
    sales_rep text,
    requested_date date,
    request_method text,
    sent_date date,
    ordered_date date,
    sales_order_id uuid REFERENCES sales_orders(id),
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT quotations_sent_after_requested
        CHECK (sent_date IS NULL OR requested_date IS NULL OR sent_date >= requested_date)
);

CREATE TABLE IF NOT EXISTS quotation_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_id uuid NOT NULL REFERENCES quotations(id),
    line_no integer NOT NULL CHECK (line_no > 0),
    product_id uuid NOT NULL REFERENCES products(id),
    quantity integer NOT NULL CHECK (quantity > 0),
    order_unit text,
    piece_qty integer CHECK (piece_qty >= 0),
    unit_price numeric CHECK (unit_price >= 0),
    currency char(3) NOT NULL DEFAULT 'JPY' CHECK (currency ~ '^[A-Z]{3}$'),
    line_note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT quotation_lines_quotation_line_no_unique UNIQUE (quotation_id, line_no)
);

-- =========================================================
-- 8. 受注の経過メモ（Sheet1 AT「日付と状況」）
-- =========================================================
CREATE TABLE IF NOT EXISTS order_status_notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sales_order_id uuid NOT NULL REFERENCES sales_orders(id),
    noted_on date NOT NULL DEFAULT current_date,
    content text NOT NULL CHECK (btrim(content) <> ''),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid
);

-- =========================================================
-- 9. インデックス
-- =========================================================
CREATE INDEX IF NOT EXISTS option_values_list_key_idx ON option_values (list_key, sort_order);
CREATE INDEX IF NOT EXISTS quotations_customer_id_idx ON quotations (customer_id);
CREATE INDEX IF NOT EXISTS quotations_sales_order_id_idx ON quotations (sales_order_id);
CREATE INDEX IF NOT EXISTS quotation_lines_quotation_id_idx ON quotation_lines (quotation_id);
CREATE INDEX IF NOT EXISTS quotation_lines_product_id_idx ON quotation_lines (product_id);
CREATE INDEX IF NOT EXISTS order_status_notes_sales_order_id_idx ON order_status_notes (sales_order_id, noted_on);
CREATE INDEX IF NOT EXISTS invoice_lines_sales_order_line_id_idx ON invoice_lines (sales_order_line_id);
CREATE INDEX IF NOT EXISTS purchase_order_lines_sales_order_line_id_idx ON purchase_order_lines (sales_order_line_id);

-- =========================================================
-- 10. updated_at / 監査 / RLS（新規テーブル）
-- =========================================================
DO $$
DECLARE
    table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'option_values',
        'quotations',
        'quotation_lines',
        'order_status_notes'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', table_name || '_set_updated_at', table_name);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
            table_name || '_set_updated_at',
            table_name
        );
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', table_name || '_audit_row_change', table_name);
        EXECUTE format(
            'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_row_change()',
            table_name || '_audit_row_change',
            table_name
        );
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    END LOOP;
END;
$$;

-- =========================================================
-- 11. オーダー管理表ビュー（Sheet1 の 1 行 = 受注明細 1 件）
-- =========================================================
CREATE OR REPLACE VIEW v_order_management
WITH (security_invoker = true) AS
SELECT
    sol.id                          AS sales_order_line_id,
    so.id                           AS sales_order_id,
    inv.invoice_no,                                   -- A
    inv.document_url                AS invoice_url,   -- A（リンク）
    c.customer_symbol,                                -- B
    c.clinic_name,                                    -- C
    so.sales_rep,                                     -- D
    p.product_name,                                   -- E
    sol.quantity,                                     -- F
    sol.order_unit,                                   -- G
    sol.piece_qty,                                    -- H / AQ
    so.billing_note,                                  -- I
    sol.product_note,                                 -- J
    sol.stock_check_status,                           -- K
    so.order_date,                                    -- L
    so.order_channel,                                 -- M
    inv.sent_date                   AS invoice_sent_date,    -- N
    inv.send_method                 AS invoice_send_method,  -- O
    inv.sent_date + 7               AS payment_alert_date,   -- P
    inv.due_date,                                     -- Q
    c.transfer_name,                                  -- R
    inv.amount                      AS invoice_amount,       -- S
    inv.payment_notified_date,                        -- T
    pay.paid_date,                                    -- U
    po.ordered_date                 AS po_ordered_date,      -- V
    po.po_no,                                         -- W
    so.deal_type,                                     -- X
    po.box_status,                                    -- Y
    po.packing_list_status,                           -- Z
    sh.carrier_booked_date,                           -- AA
    sh.carrier,                                       -- AB
    sh.etd                          AS scheduled_ship_date,  -- AC
    sh.shipped_date,                                  -- AD
    sh.scheduled_delivery_date,                       -- AE
    ia.applied_date                 AS import_docs_sent_date,     -- AF
    ia.mhlw_application_no,                           -- AG
    ia.confirmed_date               AS import_docs_returned_date, -- AH
    ia.carrier_submitted_date,                        -- AI
    sh.bl_awb_no,                                     -- AJ
    sh.delivered_date,                                -- AK
    sh.note                         AS shipping_note,        -- AL
    c.region,                                         -- AM
    pay.paid_date + 21              AS paid_plus_21_date,    -- AN
    so.order_date + 21              AS order_plus_21_date,   -- AO
    p.product_code,                                   -- AR
    po.payoneer_submitted_date,                       -- AS
    notes.status_notes                                -- AT
FROM sales_order_lines sol
JOIN sales_orders so ON so.id = sol.sales_order_id
JOIN customers c     ON c.id = so.customer_id
JOIN products p      ON p.id = sol.product_id
LEFT JOIN LATERAL (
    SELECT i.*
    FROM invoice_lines il
    JOIN invoices i ON i.id = il.invoice_id
    WHERE il.sales_order_line_id = sol.id AND il.is_active AND i.is_active
    ORDER BY i.invoice_date DESC, i.created_at DESC
    LIMIT 1
) inv ON true
LEFT JOIN LATERAL (
    SELECT max(pm.paid_date) AS paid_date
    FROM payments pm
    WHERE pm.invoice_id = inv.id AND pm.is_active
) pay ON true
LEFT JOIN LATERAL (
    SELECT o.*
    FROM purchase_order_lines pol
    JOIN purchase_orders o ON o.id = pol.purchase_order_id
    WHERE pol.sales_order_line_id = sol.id AND pol.is_active AND o.is_active
    ORDER BY o.ordered_date DESC, o.created_at DESC
    LIMIT 1
) po ON true
LEFT JOIN LATERAL (
    SELECT s.*
    FROM shipments s
    WHERE s.purchase_order_id = po.id
      AND s.direction IN ('direct', 'international')
      AND s.is_active
    ORDER BY (s.direction = 'direct') DESC, s.created_at DESC
    LIMIT 1
) sh ON true
LEFT JOIN LATERAL (
    SELECT a.*
    FROM import_applications a
    WHERE a.purchase_order_id = po.id AND a.is_active
    ORDER BY a.created_at DESC
    LIMIT 1
) ia ON true
LEFT JOIN LATERAL (
    SELECT string_agg(to_char(n.noted_on, 'MM/DD') || ' ' || n.content, E'\n' ORDER BY n.noted_on, n.created_at)
           AS status_notes
    FROM order_status_notes n
    WHERE n.sales_order_id = so.id AND n.is_active
) notes ON true
WHERE sol.is_active AND so.is_active;

-- =========================================================
-- 12. 選択肢の初期データ（リストシート）
-- =========================================================
INSERT INTO option_values (list_key, value, sort_order)
SELECT v.list_key, v.value, v.sort_order
FROM (VALUES
    ('progress', '未', 1), ('progress', '済', 2), ('progress', '不要', 3),
    ('presence', '有', 1), ('presence', '無', 2),
    ('region', '東', 1), ('region', '西', 2),
    ('sales_rep', '市山', 1), ('sales_rep', '小林', 2), ('sales_rep', '両方', 3), ('sales_rep', '福田', 4),
    ('necessity', '要', 1), ('necessity', '不要', 2),
    ('deal_type', 'サンプル', 1), ('deal_type', '初回取引', 2),
    ('order_unit', 'パウチ', 1), ('order_unit', '個', 2), ('order_unit', '箱', 3), ('order_unit', 'set', 4),
    ('order_unit', 'vial', 5), ('order_unit', '本', 6), ('order_unit', '数', 7), ('order_unit', '枚', 8),
    ('order_channel', 'mail', 1), ('order_channel', 'fax', 2), ('order_channel', 'line', 3),
    ('order_channel', '小林M', 4), ('order_channel', '市山M', 5), ('order_channel', '電話', 6),
    ('order_channel', '不明', 7), ('order_channel', '訪問', 8), ('order_channel', 'インスタ', 9),
    ('order_channel', 'SMS小', 10), ('order_channel', 'オンライン面談', 11), ('order_channel', 'form', 12),
    ('order_channel', '市山SMS', 13), ('order_channel', '学会', 14), ('order_channel', '電話中野', 15),
    ('invoice_send_method', 'mail', 1), ('invoice_send_method', 'fax', 2), ('invoice_send_method', '郵送', 3),
    ('invoice_send_method', 'line市', 4), ('invoice_send_method', 'line小', 5), ('invoice_send_method', 'Bill one', 6),
    ('invoice_send_method', 'paypal', 7), ('invoice_send_method', '持参', 8), ('invoice_send_method', 'line福', 9),
    ('invoice_send_method', 'mail福', 10), ('invoice_send_method', 'mail市', 11), ('invoice_send_method', 'mail小', 12),
    ('carrier', 'DHL', 1), ('carrier', 'UPS', 2), ('carrier', 'EMS', 3), ('carrier', 'Fedex', 4)
) AS v(list_key, value, sort_order)
ON CONFLICT (list_key, value) DO NOTHING;

COMMIT;

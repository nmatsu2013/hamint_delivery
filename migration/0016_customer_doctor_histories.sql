-- 2026-12-09 追加要望（help/req_12_9.md）
-- ・顧客・医師の適用期間付き入力履歴
-- ・年間割引率（customer_discount_rates）の終了日未定対応
BEGIN;

-- =========================================================
-- 1. 顧客情報の入力履歴
-- =========================================================
CREATE TABLE IF NOT EXISTS customer_information_histories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES customers(id),
    clinic_name text NOT NULL,
    postal_code text NOT NULL,
    address text NOT NULL,
    tel text,
    valid_from date NOT NULL,
    valid_to date,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT customer_information_histories_valid_period
        CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT customer_information_histories_clinic_name_not_blank
        CHECK (btrim(clinic_name) <> '')
);

DO $$ BEGIN
    ALTER TABLE customer_information_histories
        ADD CONSTRAINT customer_information_histories_no_overlap
        EXCLUDE USING gist (
            customer_id WITH =,
            daterange(valid_from, COALESCE(valid_to, 'infinity'::date), '[]') WITH &&
        ) WHERE (is_active);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS customer_information_histories_customer_valid_from_idx
    ON customer_information_histories (customer_id, valid_from DESC);

-- =========================================================
-- 2. 医師情報の入力履歴
-- =========================================================
CREATE TABLE IF NOT EXISTS doctor_information_histories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id uuid NOT NULL REFERENCES doctors(id),
    display_name text NOT NULL,
    address text,
    tel text,
    valid_from date NOT NULL,
    valid_to date,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT doctor_information_histories_valid_period
        CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT doctor_information_histories_display_name_not_blank
        CHECK (btrim(display_name) <> '')
);

DO $$ BEGIN
    ALTER TABLE doctor_information_histories
        ADD CONSTRAINT doctor_information_histories_no_overlap
        EXCLUDE USING gist (
            doctor_id WITH =,
            daterange(valid_from, COALESCE(valid_to, 'infinity'::date), '[]') WITH &&
        ) WHERE (is_active);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS doctor_information_histories_doctor_valid_from_idx
    ON doctor_information_histories (doctor_id, valid_from DESC);

-- =========================================================
-- 3. updated_at / 監査 / RLS
-- =========================================================
DO $$
DECLARE
    table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'customer_information_histories',
        'doctor_information_histories'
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

-- customer_discount_rates にも監査・更新トリガーを付与する。
DROP TRIGGER IF EXISTS customer_discount_rates_set_updated_at ON customer_discount_rates;
CREATE TRIGGER customer_discount_rates_set_updated_at
    BEFORE UPDATE ON customer_discount_rates
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS customer_discount_rates_audit_row_change ON customer_discount_rates;
CREATE TRIGGER customer_discount_rates_audit_row_change
    AFTER INSERT OR UPDATE OR DELETE ON customer_discount_rates
    FOR EACH ROW EXECUTE FUNCTION audit_row_change();

-- =========================================================
-- 4. 既存データの初回履歴移行
-- =========================================================
INSERT INTO customer_information_histories
    (customer_id, clinic_name, postal_code, address, tel, valid_from, valid_to, is_active)
SELECT c.id, c.clinic_name, c.postal_code, c.address, c.tel,
       (c.created_at AT TIME ZONE 'Asia/Tokyo')::date, NULL, true
FROM customers c
WHERE NOT EXISTS (
    SELECT 1 FROM customer_information_histories h
    WHERE h.customer_id = c.id AND h.is_active
);

INSERT INTO doctor_information_histories
    (doctor_id, display_name, address, tel, valid_from, valid_to, is_active)
SELECT d.id, d.display_name, d.address, d.tel,
       (d.created_at AT TIME ZONE 'Asia/Tokyo')::date, NULL, true
FROM doctors d
WHERE NOT EXISTS (
    SELECT 1 FROM doctor_information_histories h
    WHERE h.doctor_id = d.id AND h.is_active
);

-- =========================================================
-- 5. 年間割引率: 適用終了日の未定（NULL）を許可する
-- =========================================================
ALTER TABLE customer_discount_rates ALTER COLUMN valid_to DROP NOT NULL;
ALTER TABLE customer_discount_rates DROP CONSTRAINT IF EXISTS customer_discount_rates_valid_period;
ALTER TABLE customer_discount_rates
    ADD CONSTRAINT customer_discount_rates_valid_period
    CHECK (valid_to IS NULL OR valid_to >= valid_from);

ALTER TABLE customer_discount_rates DROP CONSTRAINT IF EXISTS customer_discount_rates_no_overlap;
ALTER TABLE customer_discount_rates
    ADD CONSTRAINT customer_discount_rates_no_overlap
    EXCLUDE USING gist (
        customer_id WITH =,
        daterange(valid_from, COALESCE(valid_to, 'infinity'::date), '[]') WITH &&
    ) WHERE (is_active);

COMMIT;

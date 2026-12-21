-- 請求先・医療法人・院の3階層化（GAP-01）
BEGIN;

CREATE TABLE IF NOT EXISTS medical_corporations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    corporation_code text NOT NULL UNIQUE,
    corporation_name text NOT NULL,
    corporation_name_kana text,
    postal_code text,
    address text,
    tel text,
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid
);

CREATE TABLE IF NOT EXISTS billing_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    billing_code text NOT NULL UNIQUE,
    billing_name text NOT NULL,
    billing_name_kana text,
    email text,
    postal_code text,
    address text,
    tel text,
    billing_cycle text NOT NULL DEFAULT 'per_order'
        CHECK (billing_cycle IN ('per_order', 'monthly')),
    closing_day integer CHECK (closing_day IS NULL OR closing_day BETWEEN 1 AND 31),
    payment_terms text,
    invoice_addressee_type text NOT NULL DEFAULT 'clinic'
        CHECK (invoice_addressee_type IN ('billing_name', 'corporation', 'clinic')),
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid
);

CREATE INDEX IF NOT EXISTS billing_accounts_billing_name_idx
    ON billing_accounts (billing_name);
CREATE INDEX IF NOT EXISTS medical_corporations_name_idx
    ON medical_corporations (corporation_name);

ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS medical_corporation_id uuid REFERENCES medical_corporations(id);
CREATE INDEX IF NOT EXISTS customers_medical_corporation_idx
    ON customers (medical_corporation_id);

CREATE TABLE IF NOT EXISTS customer_billing_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES customers(id),
    billing_account_id uuid NOT NULL REFERENCES billing_accounts(id),
    valid_from date NOT NULL,
    valid_to date,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT customer_billing_assignments_period_check
        CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT customer_billing_assignments_no_overlap
        EXCLUDE USING gist (
            customer_id WITH =,
            daterange(valid_from, valid_to, '[]') WITH &&
        ) WHERE (is_active)
);

CREATE INDEX IF NOT EXISTS customer_billing_assignments_customer_idx
    ON customer_billing_assignments (customer_id, valid_from DESC);
CREATE INDEX IF NOT EXISTS customer_billing_assignments_account_idx
    ON customer_billing_assignments (billing_account_id);

ALTER TABLE invoices
    ADD COLUMN IF NOT EXISTS billing_account_id uuid REFERENCES billing_accounts(id),
    ADD COLUMN IF NOT EXISTS invoice_addressee_name text,
    ADD COLUMN IF NOT EXISTS invoice_addressee_address text,
    ADD COLUMN IF NOT EXISTS invoice_addressee_email text,
    ADD COLUMN IF NOT EXISTS invoice_addressee_postal_code text,
    ADD COLUMN IF NOT EXISTS invoice_addressee_payment_terms text;
CREATE INDEX IF NOT EXISTS invoices_billing_account_idx
    ON invoices (billing_account_id);

-- 既存顧客を請求先へ移行する（台帳の補完は別途。空欄は顧客情報で暫定補完する）。
INSERT INTO billing_accounts (
    billing_code, billing_name, billing_name_kana, email, postal_code, address, tel,
    billing_cycle, closing_day, payment_terms, invoice_addressee_type, note
)
SELECT
    'BA-' || c.customer_code, c.clinic_name, c.clinic_name_kana, c.email,
    c.postal_code, c.address, c.tel,
    COALESCE(c.billing_cycle, 'per_order'), c.closing_day, c.payment_terms,
    'clinic', c.note
FROM customers c
WHERE NOT EXISTS (
    SELECT 1 FROM billing_accounts ba WHERE ba.billing_code = 'BA-' || c.customer_code
);

INSERT INTO customer_billing_assignments (
    id, customer_id, billing_account_id, valid_from, is_active
)
SELECT gen_random_uuid(), c.id, ba.id, '1900-01-01', true
FROM customers c
JOIN billing_accounts ba ON ba.billing_code = 'BA-' || c.customer_code
WHERE NOT EXISTS (
    SELECT 1 FROM customer_billing_assignments a
    WHERE a.customer_id = c.id AND a.is_active
);

-- 既存請求へ作成時点の請求先を補完する。
UPDATE invoices inv
SET billing_account_id = src.billing_account_id,
    invoice_addressee_name = COALESCE(inv.invoice_addressee_name, src.billing_name),
    invoice_addressee_address = COALESCE(inv.invoice_addressee_address, src.address),
    invoice_addressee_email = COALESCE(inv.invoice_addressee_email, src.email),
    invoice_addressee_postal_code = COALESCE(inv.invoice_addressee_postal_code, src.postal_code),
    invoice_addressee_payment_terms = COALESCE(inv.invoice_addressee_payment_terms, src.payment_terms)
FROM (
    SELECT DISTINCT ON (a.customer_id)
        a.customer_id,
        ba.id AS billing_account_id,
        ba.billing_name,
        ba.address,
        ba.email,
        ba.postal_code,
        ba.payment_terms
    FROM customer_billing_assignments a
    JOIN billing_accounts ba ON ba.id = a.billing_account_id
    WHERE a.is_active
    ORDER BY a.customer_id, a.valid_from DESC
) src
WHERE inv.customer_id = src.customer_id
  AND inv.billing_account_id IS NULL;

DO $$
DECLARE
    table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'billing_accounts', 'medical_corporations', 'customer_billing_assignments'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', table_name || '_set_updated_at', table_name);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
            table_name || '_set_updated_at', table_name
        );
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', table_name || '_audit_row_change', table_name);
        EXECUTE format(
            'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_row_change()',
            table_name || '_audit_row_change', table_name
        );
    END LOOP;
END $$;

ALTER TABLE billing_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE medical_corporations ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_billing_assignments ENABLE ROW LEVEL SECURITY;

COMMIT;

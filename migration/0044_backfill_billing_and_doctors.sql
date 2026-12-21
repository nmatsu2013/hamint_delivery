-- insert.sql で追加された院・医師へ、請求先割当・医療法人・代表医師・医師免許番号を補完する。
-- 0037/0038 が insert.sql より先に適用された環境向けの追補。
BEGIN;

-- 1. 台帳備考に明示された「法人名: ...」から医療法人を作成する。
WITH corp_names AS (
    SELECT DISTINCT btrim(substring(note from '法人名[:：]([^\n]+)')) AS corporation_name
    FROM customers
    WHERE is_active
      AND note ~ '法人名[:：]'
      AND btrim(substring(note from '法人名[:：]([^\n]+)')) <> ''
),
numbered AS (
    SELECT corporation_name,
           'MC-' || lpad(row_number() OVER (ORDER BY corporation_name)::text, 4, '0') AS corporation_code
    FROM corp_names
)
INSERT INTO medical_corporations (corporation_code, corporation_name, is_active)
SELECT corporation_code, corporation_name, true
FROM numbered
ON CONFLICT (corporation_code) DO NOTHING;

UPDATE customers c
SET medical_corporation_id = mc.id
FROM medical_corporations mc
WHERE c.is_active
  AND c.medical_corporation_id IS NULL
  AND c.note ~ '法人名[:：]'
  AND mc.corporation_name = btrim(substring(c.note from '法人名[:：]([^\n]+)'));

-- 2. 有効な院に請求先を作成し、現在有効な割当を1件持たせる。
INSERT INTO billing_accounts (
    billing_code, billing_name, billing_name_kana, email, postal_code, address, tel,
    billing_cycle, closing_day, payment_terms, invoice_addressee_type, note, is_active
)
SELECT
    'BA-' || c.customer_code, c.clinic_name, c.clinic_name_kana, c.email,
    c.postal_code, c.address, c.tel,
    COALESCE(c.billing_cycle, 'per_order'), c.closing_day, c.payment_terms,
    'clinic', c.note, true
FROM customers c
WHERE c.is_active
  AND NOT EXISTS (
      SELECT 1 FROM billing_accounts ba WHERE ba.billing_code = 'BA-' || c.customer_code
  );

INSERT INTO customer_billing_assignments (
    id, customer_id, billing_account_id, valid_from, valid_to, is_active
)
SELECT gen_random_uuid(), c.id, ba.id, '1900-01-01', NULL, true
FROM customers c
JOIN billing_accounts ba ON ba.billing_code = 'BA-' || c.customer_code
WHERE c.is_active
  AND NOT EXISTS (
      SELECT 1 FROM customer_billing_assignments a WHERE a.customer_id = c.id
  );

-- 3. 医師の資格欄に明示された医師免許番号を専用項目へ補完する。
UPDATE doctors
SET medical_license_no = btrim(substring(qualifications from '医師免許[^0-9]*([0-9]+)'))
WHERE medical_license_no IS NULL
  AND qualifications ~ '医師免許'
  AND substring(qualifications from '医師免許[^0-9]*([0-9]+)') IS NOT NULL;

-- 4. 医師が登録されているのに代表医師が未設定の院へ、最古の有効医師を設定する。
UPDATE customers c
SET representative_doctor_id = d.id
FROM (
    SELECT DISTINCT ON (customer_id) customer_id, id
    FROM doctors
    WHERE is_active
    ORDER BY customer_id, created_at ASC, id ASC
) d
WHERE d.customer_id = c.id
  AND c.representative_doctor_id IS NULL;

COMMIT;

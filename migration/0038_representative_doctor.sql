-- 代表医師と医師免許番号（GAP-02）
BEGIN;

ALTER TABLE doctors ADD COLUMN IF NOT EXISTS medical_license_no text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS representative_doctor_id uuid REFERENCES doctors(id);

-- 既存データは各顧客で最も古い有効医師を代表医師として補完する。医師0件はNULLのまま。
UPDATE customers c
SET representative_doctor_id = d.id
FROM (
    SELECT DISTINCT ON (customer_id)
        customer_id, id
    FROM doctors
    WHERE is_active
    ORDER BY customer_id, created_at ASC, id ASC
) d
WHERE d.customer_id = c.id
  AND c.representative_doctor_id IS NULL;

CREATE INDEX IF NOT EXISTS customers_representative_doctor_idx
    ON customers (representative_doctor_id);

COMMIT;

BEGIN;

ALTER TABLE import_applications
  ADD COLUMN IF NOT EXISTS application_type_id uuid REFERENCES import_application_types(id);

UPDATE import_applications ia
SET application_type_id = t.id
FROM import_application_types t
WHERE ia.application_type_id IS NULL
  AND ia.application_type = t.type_name;

CREATE TABLE IF NOT EXISTS import_application_fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES import_applications(id),
  fee_type_id uuid NOT NULL REFERENCES import_fee_types(id),
  amount numeric NOT NULL DEFAULT 0 CHECK (amount >= 0),
  rate numeric CHECK (rate IS NULL OR rate >= 0),
  currency char(3) NOT NULL DEFAULT 'JPY' CHECK (currency ~ '^[A-Z]{3}$'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid
);

CREATE UNIQUE INDEX IF NOT EXISTS import_application_fees_active_unique
  ON import_application_fees (application_id, fee_type_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS import_application_fees_application_idx
  ON import_application_fees (application_id) WHERE is_active;

DROP TRIGGER IF EXISTS import_application_fees_set_updated_at ON import_application_fees;
CREATE TRIGGER import_application_fees_set_updated_at BEFORE UPDATE ON import_application_fees
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS import_application_fees_audit_row_change ON import_application_fees;
CREATE TRIGGER import_application_fees_audit_row_change AFTER INSERT OR UPDATE OR DELETE ON import_application_fees
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

ALTER TABLE import_application_fees ENABLE ROW LEVEL SECURITY;

COMMIT;

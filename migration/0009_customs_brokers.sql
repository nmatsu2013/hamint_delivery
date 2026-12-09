-- 通関業者マスタ
BEGIN;

CREATE TABLE IF NOT EXISTS customs_brokers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_code text NOT NULL UNIQUE,
  broker_name text NOT NULL,
  contact_name text,
  tel text,
  email text,
  address text,
  note text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid
);

INSERT INTO customs_brokers (broker_code, broker_name)
SELECT 'CB' || lpad(row_number() over (order by customs_broker)::text, 3, '0'), customs_broker
FROM (SELECT DISTINCT customs_broker FROM import_applications
      WHERE customs_broker IS NOT NULL AND btrim(customs_broker) <> '') existing
ON CONFLICT (broker_code) DO NOTHING;

DROP TRIGGER IF EXISTS customs_brokers_set_updated_at ON customs_brokers;
CREATE TRIGGER customs_brokers_set_updated_at BEFORE UPDATE ON customs_brokers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS customs_brokers_audit_row_change ON customs_brokers;
CREATE TRIGGER customs_brokers_audit_row_change AFTER INSERT OR UPDATE OR DELETE ON customs_brokers
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
ALTER TABLE customs_brokers ENABLE ROW LEVEL SECURITY;

COMMIT;

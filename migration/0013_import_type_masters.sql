-- 輸入費用の料金種別・輸入確認申請種別マスタ
BEGIN;

CREATE TABLE IF NOT EXISTS import_fee_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_code text NOT NULL UNIQUE,
  type_name text NOT NULL UNIQUE,
  calculation_method text NOT NULL DEFAULT 'actual'
    CHECK (calculation_method IN ('fixed', 'rate', 'actual')),
  description text,
  sort_order integer NOT NULL DEFAULT 10,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid
);

CREATE TABLE IF NOT EXISTS import_application_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_code text NOT NULL UNIQUE,
  type_name text NOT NULL UNIQUE,
  description text,
  sort_order integer NOT NULL DEFAULT 10,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid
);

INSERT INTO import_fee_types
  (type_code, type_name, calculation_method, description, sort_order)
VALUES
  ('IMPORT_AGENCY', '輸入代行手数料', 'rate', '輸入代行業務に対する手数料', 10),
  ('IMPORT_CONFIRMATION', '輸入確認申請費用', 'fixed', '輸入確認申請・書類作成にかかる費用', 20),
  ('CUSTOMS_CLEARANCE', '通関手数料', 'fixed', '通関業者へ支払う申告・取扱手数料', 30),
  ('CUSTOMS_DUTY', '関税', 'actual', '輸入申告時に課される関税', 40),
  ('IMPORT_TAX', '輸入消費税', 'actual', '輸入時に課される消費税・地方消費税', 50),
  ('INTERNATIONAL_FREIGHT', '国際送料', 'actual', '海外から国内までの輸送費', 60),
  ('DOMESTIC_DELIVERY', '国内配送料', 'actual', '通関後の国内配送費', 70),
  ('CARGO_INSURANCE', '貨物保険料', 'actual', '国際輸送に付保する保険料', 80),
  ('STORAGE', '保管料', 'actual', '空港・港湾・倉庫等で発生する保管料', 90),
  ('INSPECTION_HANDLING', '検査・取扱手数料', 'actual', '検査、立会い、荷役等の費用', 100),
  ('OTHER', 'その他', 'actual', '上記以外の輸入関連費用', 999)
ON CONFLICT (type_code) DO UPDATE SET
  type_name = EXCLUDED.type_name,
  calculation_method = EXCLUDED.calculation_method,
  description = EXCLUDED.description,
  sort_order = EXCLUDED.sort_order;

INSERT INTO import_application_types
  (type_code, type_name, description, sort_order)
VALUES
  ('TRIAL_CORPORATE', '治験（企業）用', '企業が実施する治験を目的とした輸入', 10),
  ('CLINICAL_TRIAL_DOCTOR', '臨床試験（医師）用', '医師が実施する臨床試験を目的とした輸入', 20),
  ('RESEARCH_SAMPLE', '試験研究・社内見本用', '試験研究または社内見本を目的とした輸入', 30),
  ('EXHIBITION', '展示用', '学会・展示会等での展示を目的とした輸入', 40),
  ('PERSONAL_USE', '個人用', '輸入者本人の使用を目的とした輸入', 50),
  ('MEDICAL_PROFESSIONAL', '医療従事者個人用', '医療従事者が自己の患者への使用を目的とした輸入', 60),
  ('REIMPORT_RETURN', '再輸入品・返送品用', '再輸入または海外からの返送品', 70),
  ('OTHER', 'その他', '上記以外の目的による輸入', 999)
ON CONFLICT (type_code) DO UPDATE SET
  type_name = EXCLUDED.type_name,
  description = EXCLUDED.description,
  sort_order = EXCLUDED.sort_order;

DROP TRIGGER IF EXISTS import_fee_types_set_updated_at ON import_fee_types;
CREATE TRIGGER import_fee_types_set_updated_at BEFORE UPDATE ON import_fee_types
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS import_fee_types_audit_row_change ON import_fee_types;
CREATE TRIGGER import_fee_types_audit_row_change AFTER INSERT OR UPDATE OR DELETE ON import_fee_types
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

DROP TRIGGER IF EXISTS import_application_types_set_updated_at ON import_application_types;
CREATE TRIGGER import_application_types_set_updated_at BEFORE UPDATE ON import_application_types
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS import_application_types_audit_row_change ON import_application_types;
CREATE TRIGGER import_application_types_audit_row_change AFTER INSERT OR UPDATE OR DELETE ON import_application_types
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

ALTER TABLE import_fee_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_application_types ENABLE ROW LEVEL SECURITY;

COMMIT;

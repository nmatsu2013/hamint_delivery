-- 有効な顧客には、最低1件の有効な名称を必須とする。
BEGIN;

-- 既存の不足データへ顧客本体の正式名を補完する。
INSERT INTO customer_name_aliases
  (customer_id, alias, alias_normalized, alias_kind, is_active)
SELECT c.id, c.clinic_name,
       upper(regexp_replace(normalize(c.clinic_name, NFKC), '[[:space:]]', '', 'g')),
       'ja', true
FROM customers c
WHERE c.is_active
  AND NOT EXISTS (
    SELECT 1 FROM customer_name_aliases a
    WHERE a.customer_id = c.id AND a.is_active
  );

-- SQLや取込スクリプトから顧客を作成した場合も、正式名を自動作成する。
CREATE OR REPLACE FUNCTION ensure_customer_name_alias_after_insert()
RETURNS trigger AS $$
BEGIN
  IF NEW.is_active THEN
    INSERT INTO customer_name_aliases
      (customer_id, alias, alias_normalized, alias_kind, is_active, created_by, updated_by)
    VALUES (
      NEW.id,
      NEW.clinic_name,
      upper(regexp_replace(normalize(NEW.clinic_name, NFKC), '[[:space:]]', '', 'g')),
      'ja', true, NEW.created_by, NEW.updated_by
    )
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS customers_ensure_name_alias ON customers;
CREATE TRIGGER customers_ensure_name_alias
  AFTER INSERT ON customers
  FOR EACH ROW EXECUTE FUNCTION ensure_customer_name_alias_after_insert();

-- 有効な顧客に残る最後の有効名称は、無効化・削除できない。
CREATE OR REPLACE FUNCTION protect_last_customer_name_alias()
RETURNS trigger AS $$
DECLARE
  target_customer_id uuid := OLD.customer_id;
BEGIN
  IF OLD.is_active
     AND (TG_OP = 'DELETE' OR NOT NEW.is_active OR NEW.customer_id <> OLD.customer_id)
     AND EXISTS (SELECT 1 FROM customers c WHERE c.id = target_customer_id AND c.is_active)
     AND NOT EXISTS (
       SELECT 1 FROM customer_name_aliases a
       WHERE a.customer_id = target_customer_id
         AND a.is_active
         AND a.id <> OLD.id
     ) THEN
    RAISE EXCEPTION '有効な顧客には1件以上の名称が必要です' USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS customer_name_aliases_protect_last ON customer_name_aliases;
CREATE TRIGGER customer_name_aliases_protect_last
  BEFORE UPDATE OR DELETE ON customer_name_aliases
  FOR EACH ROW EXECUTE FUNCTION protect_last_customer_name_alias();

COMMIT;

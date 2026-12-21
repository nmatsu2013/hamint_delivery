-- 0027適用済み環境へ、名称正規化と再有効化時の保証を反映する。
-- 新規環境では0027と同じ処理を再実行するが、全処理は冪等である。
BEGIN;

CREATE OR REPLACE FUNCTION normalize_customer_name_alias(input text)
RETURNS text AS $$
DECLARE
  fallback text := upper(normalize(input, NFKC));
  normalized text;
  removable_word text;
BEGIN
  normalized := translate(
    fallback,
    'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔゕゖ',
    'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶ'
  );

  FOREACH removable_word IN ARRAY ARRAY[
    '医療法人社団', '一般社団法人', '株式会社', '医療法人',
    'CO.,LTD', 'INC', 'LLC', '(株)', '（株）',
    'カ）', 'カ)', 'イ）', 'イ)', 'イリョウホウジン'
  ]
  LOOP
    normalized := replace(normalized, removable_word, '');
  END LOOP;

  normalized := regexp_replace(normalized, '[[:space:]]', '', 'g');
  normalized := translate(normalized, '・.,-‐()（）「」''"', '');
  RETURN CASE WHEN normalized = '' THEN fallback ELSE normalized END;
END;
$$ LANGUAGE plpgsql IMMUTABLE STRICT;

WITH ranked_aliases AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY customer_id, normalize_customer_name_alias(alias)
           ORDER BY
             CASE alias_kind WHEN 'ja' THEN 0 WHEN 'kana' THEN 1 ELSE 2 END,
             created_at,
             id
         ) AS row_no
  FROM customer_name_aliases
  WHERE is_active
)
UPDATE customer_name_aliases alias
SET is_active = false,
    updated_at = now()
FROM ranked_aliases ranked
WHERE alias.id = ranked.id
  AND ranked.row_no > 1;

UPDATE customer_name_aliases
SET alias_normalized = normalize_customer_name_alias(alias),
    updated_at = now()
WHERE alias_normalized IS DISTINCT FROM normalize_customer_name_alias(alias);

INSERT INTO customer_name_aliases
  (customer_id, alias, alias_normalized, alias_kind, is_active)
SELECT c.id, c.clinic_name,
       normalize_customer_name_alias(c.clinic_name),
       'ja', true
FROM customers c
WHERE c.is_active
  AND NOT EXISTS (
    SELECT 1 FROM customer_name_aliases a
    WHERE a.customer_id = c.id AND a.is_active
  );

CREATE OR REPLACE FUNCTION ensure_customer_name_alias()
RETURNS trigger AS $$
BEGIN
  IF NEW.is_active THEN
    INSERT INTO customer_name_aliases
      (customer_id, alias, alias_normalized, alias_kind, is_active, created_by, updated_by)
    VALUES (
      NEW.id,
      NEW.clinic_name,
      normalize_customer_name_alias(NEW.clinic_name),
      'ja', true,
      COALESCE(NEW.updated_by, NEW.created_by),
      COALESCE(NEW.updated_by, NEW.created_by)
    )
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS customers_ensure_name_alias ON customers;
DROP FUNCTION IF EXISTS ensure_customer_name_alias_after_insert();

DROP TRIGGER IF EXISTS customers_ensure_name_alias_after_insert ON customers;
CREATE TRIGGER customers_ensure_name_alias_after_insert
  AFTER INSERT ON customers
  FOR EACH ROW EXECUTE FUNCTION ensure_customer_name_alias();

DROP TRIGGER IF EXISTS customers_ensure_name_alias_after_update ON customers;
CREATE TRIGGER customers_ensure_name_alias_after_update
  AFTER UPDATE OF clinic_name, is_active ON customers
  FOR EACH ROW
  WHEN (
    NEW.is_active
    AND (
      OLD.is_active IS DISTINCT FROM NEW.is_active
      OR OLD.clinic_name IS DISTINCT FROM NEW.clinic_name
    )
  )
  EXECUTE FUNCTION ensure_customer_name_alias();

CREATE OR REPLACE FUNCTION protect_last_customer_name_alias()
RETURNS trigger AS $$
DECLARE
  target_customer_id uuid := OLD.customer_id;
  removes_active_alias boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    removes_active_alias := OLD.is_active;
  ELSIF TG_OP = 'UPDATE' THEN
    removes_active_alias := OLD.is_active AND (
      NOT NEW.is_active OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
    );
  END IF;

  IF removes_active_alias
     AND EXISTS (SELECT 1 FROM customers c WHERE c.id = target_customer_id AND c.is_active)
     AND NOT EXISTS (
       SELECT 1 FROM customer_name_aliases a
       WHERE a.customer_id = target_customer_id
         AND a.is_active
         AND a.id <> OLD.id
     ) THEN
    RAISE EXCEPTION '有効な顧客には1件以上の名称が必要です' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS customer_name_aliases_protect_last ON customer_name_aliases;
CREATE TRIGGER customer_name_aliases_protect_last
  BEFORE UPDATE OR DELETE ON customer_name_aliases
  FOR EACH ROW EXECUTE FUNCTION protect_last_customer_name_alias();

COMMIT;

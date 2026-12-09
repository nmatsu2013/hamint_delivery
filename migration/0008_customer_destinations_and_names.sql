-- 顧客 1 : 配送先 N、顧客 1 : 名称 N を明示する。
BEGIN;

COMMENT ON TABLE customer_addresses IS
  '顧客に紐づく配送先。customers 1件に対して複数レコードを保持できる。';
COMMENT ON COLUMN customer_addresses.customer_id IS
  '配送先が属する顧客。1顧客に複数の配送先を許可する。';

-- 同じ顧客内で同名の有効配送先が重複することだけを防ぐ。
CREATE UNIQUE INDEX IF NOT EXISTS customer_addresses_name_per_customer_unique
  ON customer_addresses (customer_id, lower(ship_to_name)) WHERE is_active;

COMMENT ON TABLE customer_name_aliases IS
  '顧客が持つ複数名称。正式名、カナ、英語名、別名、振込名義を1名称1レコードで保持する。';

-- 既存顧客の正式名・カナ名・振込名義を名称レコードへ移す（customersの列は互換性のため維持）。
INSERT INTO customer_name_aliases
  (customer_id, alias, alias_normalized, alias_kind, is_active)
SELECT c.id, source.alias,
       upper(regexp_replace(normalize(source.alias, NFKC), '[[:space:]]', '', 'g')),
       source.alias_kind, true
FROM customers c
CROSS JOIN LATERAL (VALUES
  (c.clinic_name, 'ja'),
  (c.clinic_name_kana, 'kana'),
  (c.transfer_name, 'transfer')
) AS source(alias, alias_kind)
WHERE source.alias IS NOT NULL AND btrim(source.alias) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM customer_name_aliases existing
    WHERE existing.customer_id = c.id AND existing.is_active
      AND existing.alias_normalized = upper(regexp_replace(normalize(source.alias, NFKC), '[[:space:]]', '', 'g'))
  );

DROP TRIGGER IF EXISTS customer_name_aliases_set_updated_at ON customer_name_aliases;
CREATE TRIGGER customer_name_aliases_set_updated_at
  BEFORE UPDATE ON customer_name_aliases FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS customer_name_aliases_audit_row_change ON customer_name_aliases;
CREATE TRIGGER customer_name_aliases_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON customer_name_aliases
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
ALTER TABLE customer_name_aliases ENABLE ROW LEVEL SECURITY;

COMMIT;

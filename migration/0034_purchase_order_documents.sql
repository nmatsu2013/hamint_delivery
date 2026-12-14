-- 自由入力の発注書帳票。既存の受注連動 purchase_orders とは分離して管理する。
BEGIN;

CREATE TABLE IF NOT EXISTS purchase_order_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_no text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT '下書き' CHECK (status IN ('下書き', '確定')),
    order_date date NOT NULL,
    shipping_date date,
    reservation_date date,
    currency char(3) NOT NULL DEFAULT 'JPY' CHECK (currency ~ '^[A-Z]{3}$'),
    supplier_name text NOT NULL,
    supplier_contact text,
    supplier_tel text,
    recipient_company text,
    recipient_name text,
    recipient_address text,
    recipient_tel text,
    issuer_name text NOT NULL DEFAULT 'HAMINT PTE. LTD.',
    issuer_contact text,
    issuer_tel text,
    introduction text NOT NULL DEFAULT '下記の通り、注文いたします。',
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid
);

CREATE TABLE IF NOT EXISTS purchase_order_document_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id uuid NOT NULL REFERENCES purchase_order_documents(id) ON DELETE CASCADE,
    line_no integer NOT NULL CHECK (line_no > 0),
    product_name text NOT NULL,
    product_code text,
    quantity numeric NOT NULL CHECK (quantity > 0),
    unit_price numeric NOT NULL CHECK (unit_price >= 0),
    line_note text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    UNIQUE (document_id, line_no)
);

CREATE INDEX IF NOT EXISTS purchase_order_documents_order_date_idx
  ON purchase_order_documents (order_date DESC);
CREATE INDEX IF NOT EXISTS purchase_order_document_lines_document_id_idx
  ON purchase_order_document_lines (document_id);

DROP TRIGGER IF EXISTS purchase_order_documents_set_updated_at ON purchase_order_documents;
CREATE TRIGGER purchase_order_documents_set_updated_at
  BEFORE UPDATE ON purchase_order_documents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS purchase_order_document_lines_set_updated_at ON purchase_order_document_lines;
CREATE TRIGGER purchase_order_document_lines_set_updated_at
  BEFORE UPDATE ON purchase_order_document_lines
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS purchase_order_documents_audit_row_change ON purchase_order_documents;
CREATE TRIGGER purchase_order_documents_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON purchase_order_documents
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
DROP TRIGGER IF EXISTS purchase_order_document_lines_audit_row_change ON purchase_order_document_lines;
CREATE TRIGGER purchase_order_document_lines_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON purchase_order_document_lines
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

ALTER TABLE purchase_order_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_document_lines ENABLE ROW LEVEL SECURITY;

COMMIT;

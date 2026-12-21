-- 請求書出力と送付履歴（GAP-06）
BEGIN;

CREATE TABLE IF NOT EXISTS invoice_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id uuid NOT NULL REFERENCES invoices(id),
    version_no integer NOT NULL CHECK (version_no > 0),
    snapshot_json jsonb NOT NULL,
    generation_note text,
    generated_at timestamptz NOT NULL DEFAULT now(),
    generated_by uuid,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT invoice_documents_invoice_version_unique UNIQUE (invoice_id, version_no)
);

CREATE TABLE IF NOT EXISTS invoice_send_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id uuid NOT NULL REFERENCES invoices(id),
    invoice_document_id uuid REFERENCES invoice_documents(id),
    sent_at timestamptz NOT NULL,
    send_method text,
    destination text,
    note text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invoice_documents_invoice_idx
    ON invoice_documents (invoice_id, version_no DESC);
CREATE INDEX IF NOT EXISTS invoice_send_history_invoice_idx
    ON invoice_send_history (invoice_id, sent_at DESC);

-- 既存の送付日・送付方法を最新送付履歴として補完する。
INSERT INTO invoice_send_history (invoice_id, sent_at, send_method, created_by, created_at)
SELECT inv.id, inv.sent_date::timestamptz, inv.send_method, inv.created_by, inv.sent_date::timestamptz
FROM invoices inv
WHERE inv.sent_date IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM invoice_send_history h WHERE h.invoice_id = inv.id
  );

DROP TRIGGER IF EXISTS invoice_send_history_audit_row_change ON invoice_send_history;
CREATE TRIGGER invoice_send_history_audit_row_change
    AFTER INSERT OR UPDATE OR DELETE ON invoice_send_history
    FOR EACH ROW EXECUTE FUNCTION audit_row_change();

ALTER TABLE invoice_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_send_history ENABLE ROW LEVEL SECURITY;

COMMIT;

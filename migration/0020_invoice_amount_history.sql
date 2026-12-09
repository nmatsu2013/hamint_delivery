BEGIN;

CREATE TABLE IF NOT EXISTS invoice_amount_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES invoices(id),
  previous_amount numeric NOT NULL CHECK (previous_amount >= 0),
  new_amount numeric NOT NULL CHECK (new_amount > 0),
  currency char(3) NOT NULL,
  note text,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by uuid
);

CREATE INDEX IF NOT EXISTS invoice_amount_history_invoice_idx
  ON invoice_amount_history (invoice_id, changed_at DESC);

COMMENT ON TABLE invoice_amount_history IS '請求額の変更履歴';

COMMIT;

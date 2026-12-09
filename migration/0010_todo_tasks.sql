-- 受注・発注・輸入・配送から自動生成するTODOの完了状態を保存
BEGIN;

CREATE TABLE IF NOT EXISTS todo_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE,
  rule_code text NOT NULL,
  process text NOT NULL CHECK (process IN ('purchase','billing_payment','import_delivery')),
  title text NOT NULL,
  detail text,
  due_date date NOT NULL,
  due_time time NOT NULL,
  sales_order_id uuid REFERENCES sales_orders(id),
  purchase_order_id uuid REFERENCES purchase_orders(id),
  import_application_id uuid REFERENCES import_applications(id),
  shipment_id uuid REFERENCES shipments(id),
  customer_id uuid REFERENCES customers(id),
  customer_name text,
  order_no text,
  product_summary text,
  requested_date date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','completed')),
  completion_kind text CHECK (completion_kind IS NULL OR completion_kind IN ('manual','auto')),
  completed_at timestamptz,
  completed_by uuid,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid
);

CREATE INDEX IF NOT EXISTS todo_tasks_due_idx ON todo_tasks (status, due_date, due_time);
CREATE INDEX IF NOT EXISTS todo_tasks_sales_order_idx ON todo_tasks (sales_order_id);

DROP TRIGGER IF EXISTS todo_tasks_set_updated_at ON todo_tasks;
CREATE TRIGGER todo_tasks_set_updated_at BEFORE UPDATE ON todo_tasks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS todo_tasks_audit_row_change ON todo_tasks;
CREATE TRIGGER todo_tasks_audit_row_change AFTER INSERT OR UPDATE OR DELETE ON todo_tasks
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
ALTER TABLE todo_tasks ENABLE ROW LEVEL SECURITY;

COMMIT;

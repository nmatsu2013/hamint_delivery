-- 顧客・製品別の配送スケジュール
BEGIN;

CREATE TABLE IF NOT EXISTS delivery_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id),
  product_id uuid NOT NULL REFERENCES products(id),
  scheduled_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  delivery_window text NOT NULL CHECK (delivery_window IN ('am', 'pm')),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'delivering', 'delivered', 'cancelled')),
  assignee_name text,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  note text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  CONSTRAINT delivery_schedules_time_order CHECK (start_time < end_time),
  CONSTRAINT delivery_schedules_unique UNIQUE
    (customer_id, product_id, scheduled_date, start_time)
);

CREATE INDEX IF NOT EXISTS delivery_schedules_customer_date_idx
  ON delivery_schedules (customer_id, scheduled_date, product_id)
  WHERE is_active;

INSERT INTO delivery_schedules
  (customer_id, product_id, scheduled_date, start_time, end_time,
   delivery_window, status, assignee_name, quantity)
SELECT c.id, p.id, v.scheduled_date::date, v.start_time::time, v.end_time::time,
       v.delivery_window, v.status, v.assignee_name, v.quantity
FROM (VALUES
  ('P001','2026-12-07','09:30','10:00','am','delivered','佐藤',20),
  ('P001','2026-12-08','09:30','10:00','am','delivered','佐藤',20),
  ('P001','2026-12-10','09:30','10:00','am','scheduled','佐藤',20),
  ('P001','2026-12-11','09:30','10:00','am','scheduled','佐藤',20),
  ('P002','2026-12-07','10:00','10:30','am','delivered','佐藤',20),
  ('P002','2026-12-08','10:00','10:30','am','delivered','佐藤',20),
  ('P002','2026-12-09','10:00','10:30','am','delivering','佐藤',20),
  ('P002','2026-12-11','10:00','10:30','am','scheduled','佐藤',20),
  ('P002','2026-12-12','10:00','10:30','am','scheduled','佐藤',20),
  ('P003','2026-12-08','11:00','11:30','am','delivered','佐藤',20),
  ('P003','2026-12-10','11:00','11:30','am','scheduled','佐藤',20),
  ('P004','2026-12-07','13:00','14:00','pm','delivered','鈴木',15),
  ('P004','2026-12-08','13:00','14:00','pm','delivered','鈴木',15),
  ('P004','2026-12-09','13:00','14:00','pm','delivering','鈴木',15),
  ('P004','2026-12-10','13:00','14:00','pm','scheduled','鈴木',15),
  ('P004','2026-12-11','13:00','14:00','pm','scheduled','鈴木',15),
  ('P005','2026-12-08','14:00','15:00','pm','delivered','田中',10),
  ('P005','2026-12-10','14:00','15:00','pm','scheduled','田中',10),
  ('P006','2026-12-07','14:30','15:30','pm','delivered','田中',10),
  ('P006','2026-12-09','14:30','15:30','pm','delivering','田中',10),
  ('P006','2026-12-11','14:30','15:30','pm','scheduled','田中',10),
  ('P007','2026-12-07','15:00','16:00','pm','delivered','伊藤',30),
  ('P007','2026-12-08','15:00','16:00','pm','delivered','伊藤',30),
  ('P007','2026-12-09','15:00','16:00','pm','delivering','伊藤',30),
  ('P007','2026-12-10','15:00','16:00','pm','scheduled','伊藤',30),
  ('P007','2026-12-11','15:00','16:00','pm','scheduled','伊藤',30),
  ('P008','2026-12-08','16:00','17:00','pm','delivered','伊藤',10),
  ('P008','2026-12-11','16:00','17:00','pm','scheduled','伊藤',10)
) AS v(product_code, scheduled_date, start_time, end_time, delivery_window,
       status, assignee_name, quantity)
JOIN customers c ON c.customer_code = 'C001' AND c.is_active
JOIN products p ON p.product_code = v.product_code AND p.is_active
ON CONFLICT (customer_id, product_id, scheduled_date, start_time) DO NOTHING;

DROP TRIGGER IF EXISTS delivery_schedules_set_updated_at ON delivery_schedules;
CREATE TRIGGER delivery_schedules_set_updated_at BEFORE UPDATE ON delivery_schedules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS delivery_schedules_audit_row_change ON delivery_schedules;
CREATE TRIGGER delivery_schedules_audit_row_change AFTER INSERT OR UPDATE OR DELETE ON delivery_schedules
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

ALTER TABLE delivery_schedules ENABLE ROW LEVEL SECURITY;

COMMIT;

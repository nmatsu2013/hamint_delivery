-- 入金状態、輸送業者予約日、申請種別、伝言タスク項目を業務フローに合わせる。
BEGIN;

ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_payment_status_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_payment_status_check
  CHECK (payment_status IN (
    'unpaid',
    'notified',
    'hold_normal',
    'hold_info_required',
    'paid',
    'cancelled'
  ));

ALTER TABLE import_applications
  ADD COLUMN IF NOT EXISTS carrier_booked_date date;

UPDATE import_applications ia
SET carrier_booked_date = booked.carrier_booked_date
FROM (
  SELECT purchase_order_id, MIN(carrier_booked_date) AS carrier_booked_date
  FROM shipments
  WHERE is_active AND carrier_booked_date IS NOT NULL
  GROUP BY purchase_order_id
) booked
WHERE ia.purchase_order_id = booked.purchase_order_id
  AND ia.carrier_booked_date IS NULL;

UPDATE import_applications ia
SET application_type_id = medical.id,
    application_type = medical.type_name,
    updated_at = now()
FROM import_application_types medical
WHERE medical.type_code = 'MEDICAL_PROFESSIONAL'
  AND (
    ia.application_type_id IS DISTINCT FROM medical.id
    OR ia.application_type IS DISTINCT FROM medical.type_name
  );

DELETE FROM import_application_types
WHERE type_code <> 'MEDICAL_PROFESSIONAL';

ALTER TABLE todo_tasks
  ADD COLUMN IF NOT EXISTS message_sender text,
  ADD COLUMN IF NOT EXISTS message_recipient text;

UPDATE todo_tasks task
SET message_sender = COALESCE(user_account.display_name, user_account.login_id, '未設定')
FROM app_users user_account
WHERE task.task_kind = 'message'
  AND task.message_sender IS NULL
  AND task.created_by = user_account.id;

UPDATE todo_tasks
SET message_sender = '未設定'
WHERE task_kind = 'message'
  AND message_sender IS NULL;

ALTER TABLE todo_tasks DROP CONSTRAINT IF EXISTS todo_tasks_message_sender_check;
ALTER TABLE todo_tasks ADD CONSTRAINT todo_tasks_message_sender_check
  CHECK (task_kind <> 'message' OR btrim(COALESCE(message_sender, '')) <> '');

COMMIT;

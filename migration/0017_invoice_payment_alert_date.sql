alter table invoices
  add column if not exists payment_alert_date date;

comment on column invoices.payment_alert_date is
  '請求の入金確認アラート日。未設定の場合は送付日+7日を使用する。';

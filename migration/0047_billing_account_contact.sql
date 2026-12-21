-- 請求先のご担当者を請求先情報として管理する。
BEGIN;

ALTER TABLE billing_accounts
    ADD COLUMN IF NOT EXISTS contact_name text;

COMMIT;

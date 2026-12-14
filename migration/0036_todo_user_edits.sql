-- 自動作成タスクを利用者が編集した後、定期同期で上書きしないための印。
BEGIN;

ALTER TABLE todo_tasks
  ADD COLUMN IF NOT EXISTS is_user_edited boolean NOT NULL DEFAULT false;

COMMIT;

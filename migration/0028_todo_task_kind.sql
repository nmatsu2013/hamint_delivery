BEGIN;

ALTER TABLE todo_tasks
  ADD COLUMN IF NOT EXISTS task_kind text NOT NULL DEFAULT 'auto';

UPDATE todo_tasks
SET task_kind = CASE
  WHEN rule_code = 'manual_task' OR dedupe_key LIKE 'manual:%' THEN 'message'
  ELSE 'auto'
END;

ALTER TABLE todo_tasks DROP CONSTRAINT IF EXISTS todo_tasks_task_kind_check;
ALTER TABLE todo_tasks
  ADD CONSTRAINT todo_tasks_task_kind_check CHECK (task_kind IN ('auto', 'message'));

COMMIT;

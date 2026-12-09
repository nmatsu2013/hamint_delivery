-- AI受注セッションのPostgreSQL保存（DynamoDBが利用できない環境向けのopt-inストア）
-- AI_SESSION_STORE=postgres のときだけ使用する。DynamoDB実装は既定のまま残す。

CREATE TABLE IF NOT EXISTS ai_order_events (
    request_id uuid PRIMARY KEY,
    actor_id uuid NOT NULL,
    session_id uuid NOT NULL,
    status text NOT NULL,
    attempt_count integer NOT NULL DEFAULT 1,
    response text,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_order_sessions (
    session_id uuid PRIMARY KEY,
    actor_id uuid NOT NULL,
    actor_user_id text NOT NULL,
    status text NOT NULL,
    revision integer NOT NULL,
    step_count integer NOT NULL,
    messages jsonb NOT NULL DEFAULT '[]'::jsonb,
    pending_tool_calls jsonb NOT NULL DEFAULT '[]'::jsonb,
    observed_ids jsonb NOT NULL DEFAULT '{}'::jsonb,
    draft jsonb,
    order_id uuid,
    order_no text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS ai_order_sessions_actor_idx
    ON ai_order_sessions (actor_id);

CREATE TABLE IF NOT EXISTS ai_order_daily_counts (
    scope text NOT NULL,
    actor_id text NOT NULL DEFAULT '',
    date_key date NOT NULL,
    count integer NOT NULL DEFAULT 0,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (scope, actor_id, date_key)
);

-- TTL（DynamoDBのTTL相当）はアプリが期限切れを読み取り対象外にし、
-- 古い行は次回の書き込み時に削除できるようインデックスを付与する。
CREATE INDEX IF NOT EXISTS ai_order_events_updated_idx ON ai_order_events (updated_at);
CREATE INDEX IF NOT EXISTS ai_order_daily_counts_expires_idx ON ai_order_daily_counts (expires_at);

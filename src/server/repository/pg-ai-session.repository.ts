import type { Pool, PoolClient } from 'pg';
import type {
  AiOrderEvent,
  AiOrderEventStatus,
  AiOrderSession,
  BeginInputParams,
  BeginInputResult,
  MarkEventProcessingParams,
} from '../domain/entities/ai-order.entity.js';
import type { AiSessionRepository } from '../domain/repositories/ai-session.repository.interface.js';

const COUNTER_TTL_MS = 48 * 60 * 60 * 1000;

interface EventRow {
  actor_id: string;
  session_id: string;
  status: string;
  attempt_count: number | string;
  response: string | null;
  updated_at: Date | string;
}

interface SessionRow {
  session_id: string;
  actor_id: string;
  actor_user_id: string;
  status: string;
  revision: number | string;
  step_count: number | string;
  messages: unknown;
  pending_tool_calls: unknown;
  observed_ids: unknown;
  draft: unknown;
  order_id: string | null;
  order_no: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  expires_at: Date | string;
}

function toIso(value: Date | string): string {
  return new Date(value).toISOString();
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function mapEvent(row: EventRow): AiOrderEvent {
  const status = row.status;
  return {
    actorId: row.actor_id,
    sessionId: row.session_id,
    status:
      status === 'completed' || status === 'failed' || status === 'processing'
        ? (status as AiOrderEventStatus)
        : 'processing',
    attemptCount: Number(row.attempt_count ?? 0),
    response: row.response,
    updatedAt: toIso(row.updated_at),
  };
}

function mapSession(row: SessionRow): AiOrderSession {
  const observed = (row.observed_ids ?? {}) as Record<string, unknown>;
  const status = row.status;
  return {
    sessionId: row.session_id,
    actorId: row.actor_id,
    actorUserId: row.actor_user_id,
    status: typeof status === 'string' ? (status as AiOrderSession['status']) : 'running',
    revision: Number(row.revision ?? 0),
    stepCount: Number(row.step_count ?? 0),
    messages: Array.isArray(row.messages) ? (row.messages as AiOrderSession['messages']) : [],
    pendingToolCalls: Array.isArray(row.pending_tool_calls)
      ? (row.pending_tool_calls as AiOrderSession['pendingToolCalls'])
      : [],
    observedIds: {
      customerIds: toStringArray(observed.customerIds),
      addressIds: toStringArray(observed.addressIds),
      productIds: toStringArray(observed.productIds),
    },
    draft: (row.draft ?? null) as AiOrderSession['draft'],
    orderId: row.order_id,
    orderNo: row.order_no,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    expiresAt: Math.floor(new Date(row.expires_at).getTime() / 1000),
  };
}

/**
 * PostgreSQL版のAIセッション/重複排除/日次上限リポジトリ。
 * DynamoDBの権限がない環境で `AI_SESSION_STORE=postgres` を指定したときだけ使う。
 */
export class PgAiSessionRepository implements AiSessionRepository {
  constructor(private readonly pool: Pool) {}

  async beginInput(params: BeginInputParams): Promise<BeginInputResult> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      // DynamoDBのTTL相当。期限切れのセッション・イベント・日次カウントを機会的に削除する。
      await client.query('delete from ai_order_sessions where expires_at < now()');
      await client.query("delete from ai_order_events where updated_at < now() - interval '24 hours'");
      await client.query('delete from ai_order_daily_counts where expires_at < now()');
      const event = await client.query(
        `insert into ai_order_events
           (request_id, actor_id, session_id, status, attempt_count, updated_at)
         values ($1,$2,$3,'processing',1,$4)
         on conflict (request_id) do nothing
         returning request_id`,
        [params.requestId, params.actorId, params.sessionId, params.now],
      );
      if ((event.rowCount ?? 0) === 0) {
        await client.query('rollback');
        return { allowed: false, reason: 'DUPLICATE' };
      }
      const globalAllowed = await this.incrementCounter(
        client,
        'GLOBAL',
        '',
        params.dateKey,
        params.globalLimit,
        params.now,
      );
      if (!globalAllowed) {
        await client.query('rollback');
        return { allowed: false, reason: 'GLOBAL' };
      }
      const userAllowed = await this.incrementCounter(
        client,
        'USER',
        params.actorId,
        params.dateKey,
        params.userLimit,
        params.now,
      );
      if (!userAllowed) {
        await client.query('rollback');
        return { allowed: false, reason: 'USER' };
      }
      await client.query('commit');
      return { allowed: true };
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getEvent(requestId: string): Promise<AiOrderEvent | null> {
    const result = await this.pool.query<EventRow>(
      `select actor_id, session_id, status, attempt_count, response, updated_at
       from ai_order_events where request_id = $1`,
      [requestId],
    );
    const row = result.rows[0];
    return row ? mapEvent(row) : null;
  }

  async markEventProcessing(params: MarkEventProcessingParams): Promise<boolean> {
    const result = await this.pool.query(
      `update ai_order_events
       set status = 'processing', session_id = $2, attempt_count = attempt_count + 1, updated_at = $4
       where request_id = $1 and actor_id = $3 and attempt_count < $5
       returning request_id`,
      [params.requestId, params.sessionId, params.actorId, params.now, params.maxAttempts],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async markEventCompleted(requestId: string, response: string, now: Date): Promise<void> {
    await this.pool.query(
      `update ai_order_events
       set status = 'completed', response = $2, updated_at = $3
       where request_id = $1`,
      [requestId, response, now],
    );
  }

  async markEventFailed(requestId: string, now: Date): Promise<void> {
    await this.pool.query(
      `update ai_order_events set status = 'failed', updated_at = $2 where request_id = $1`,
      [requestId, now],
    );
  }

  async getSession(sessionId: string): Promise<AiOrderSession | null> {
    const result = await this.pool.query<SessionRow>(
      `select session_id, actor_id, actor_user_id, status, revision, step_count,
              messages, pending_tool_calls, observed_ids, draft, order_id, order_no,
              created_at, updated_at, expires_at
       from ai_order_sessions
       where session_id = $1 and expires_at > now()`,
      [sessionId],
    );
    const row = result.rows[0];
    return row ? mapSession(row) : null;
  }

  async createSession(session: AiOrderSession): Promise<void> {
    await this.pool.query(
      `insert into ai_order_sessions
         (session_id, actor_id, actor_user_id, status, revision, step_count,
          messages, pending_tool_calls, observed_ids, draft, order_id, order_no,
          created_at, updated_at, expires_at)
       values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13,$14,$15)`,
      [
        session.sessionId,
        session.actorId,
        session.actorUserId,
        session.status,
        session.revision,
        session.stepCount,
        JSON.stringify(session.messages),
        JSON.stringify(session.pendingToolCalls),
        JSON.stringify(session.observedIds),
        session.draft ? JSON.stringify(session.draft) : null,
        session.orderId,
        session.orderNo,
        new Date(session.createdAt),
        new Date(session.updatedAt),
        new Date(session.expiresAt * 1000),
      ],
    );
  }

  async updateSession(
    session: AiOrderSession,
    expectedRevision: number,
  ): Promise<'saved' | 'conflict'> {
    const result = await this.pool.query(
      `update ai_order_sessions set
         status = $2,
         revision = $3,
         step_count = $4,
         messages = $5::jsonb,
         pending_tool_calls = $6::jsonb,
         observed_ids = $7::jsonb,
         draft = $8::jsonb,
         order_id = $9,
         order_no = $10,
         updated_at = $11,
         expires_at = $12
       where session_id = $1 and revision = $13
       returning session_id`,
      [
        session.sessionId,
        session.status,
        session.revision,
        session.stepCount,
        JSON.stringify(session.messages),
        JSON.stringify(session.pendingToolCalls),
        JSON.stringify(session.observedIds),
        session.draft ? JSON.stringify(session.draft) : null,
        session.orderId,
        session.orderNo,
        new Date(session.updatedAt),
        new Date(session.expiresAt * 1000),
        expectedRevision,
      ],
    );
    return (result.rowCount ?? 0) > 0 ? 'saved' : 'conflict';
  }

  private async incrementCounter(
    client: PoolClient,
    scope: 'GLOBAL' | 'USER',
    actorId: string,
    dateKey: string,
    limit: number,
    now: Date,
  ): Promise<boolean> {
    const result = await client.query(
      `insert into ai_order_daily_counts (scope, actor_id, date_key, count, expires_at)
       values ($1,$2,$3::date,1,$4)
       on conflict (scope, actor_id, date_key) do update
         set count = ai_order_daily_counts.count + 1,
             expires_at = excluded.expires_at
         where ai_order_daily_counts.count < $5
       returning count`,
      [scope, actorId, dateKey, new Date(now.getTime() + COUNTER_TTL_MS), limit],
    );
    return (result.rowCount ?? 0) > 0;
  }
}


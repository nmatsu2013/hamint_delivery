import type {
  AiOrderEvent,
  AiOrderSession,
  BeginInputParams,
  BeginInputResult,
  MarkEventProcessingParams,
} from '../entities/ai-order.entity.js';

/**
 * AIセッション・入力重複排除・日次上限の永続化境界（DynamoDB）。
 */
export interface AiSessionRepository {
  /** EVENTが存在しなければ、EVENT/GLOBAL/USERを1トランザクションで作成・加算する。 */
  beginInput(params: BeginInputParams): Promise<BeginInputResult>;

  getEvent(requestId: string): Promise<AiOrderEvent | null>;

  /** 失敗またはスタックしたEVENTを再処理可能にする（日次カウントは増やさない）。 */
  markEventProcessing(params: MarkEventProcessingParams): Promise<boolean>;

  markEventCompleted(requestId: string, response: string, now: Date): Promise<void>;

  markEventFailed(requestId: string, now: Date): Promise<void>;

  getSession(sessionId: string): Promise<AiOrderSession | null>;

  createSession(session: AiOrderSession): Promise<void>;

  /** revisionの楽観ロック。競合した場合は 'conflict'。 */
  updateSession(session: AiOrderSession, expectedRevision: number): Promise<'saved' | 'conflict'>;
}

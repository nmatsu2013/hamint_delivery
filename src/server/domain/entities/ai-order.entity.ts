import type {
  AiChatMessage,
  AiOrderDraft,
  AiOrderStatus,
  ObservedIds,
  ToolCall,
} from '../../../shared/ai-order.types.js';

/** DynamoDBに保存するAI受注セッション（pk: SESSION#AI_ORDER#<sessionId>）。 */
export interface AiOrderSession {
  sessionId: string;
  actorId: string;
  actorUserId: string;
  status: AiOrderStatus;
  revision: number;
  stepCount: number;
  messages: AiChatMessage[];
  pendingToolCalls: ToolCall[];
  observedIds: ObservedIds;
  draft: AiOrderDraft | null;
  orderId: string | null;
  orderNo: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: number;
}

export type AiOrderEventStatus = 'processing' | 'completed' | 'failed';

/** DynamoDBに保存する入力重複排除イベント（pk: EVENT#AI_ORDER#<requestId>）。 */
export interface AiOrderEvent {
  actorId: string;
  sessionId: string;
  status: AiOrderEventStatus;
  attemptCount: number;
  response: string | null;
  updatedAt: string;
}

export interface BeginInputParams {
  requestId: string;
  sessionId: string;
  actorId: string;
  /** Asia/Tokyo の YYYY-MM-DD */
  dateKey: string;
  userLimit: number;
  globalLimit: number;
  now: Date;
}

export type BeginInputResult =
  | { allowed: true }
  | { allowed: false; reason: 'DUPLICATE' | 'GLOBAL' | 'USER' };

export interface MarkEventProcessingParams {
  requestId: string;
  sessionId: string;
  actorId: string;
  now: Date;
  maxAttempts: number;
}

export interface AiOrderLimits {
  userDailyLimit: number;
  globalDailyLimit: number;
  sessionTtlSeconds: number;
  maxSteps: number;
}

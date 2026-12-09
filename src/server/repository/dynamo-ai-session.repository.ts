import { ConditionalCheckFailedException, DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type {
  AiOrderEvent,
  AiOrderEventStatus,
  AiOrderSession,
  BeginInputParams,
  BeginInputResult,
  MarkEventProcessingParams,
} from '../domain/entities/ai-order.entity.js';
import type { AiSessionRepository } from '../domain/repositories/ai-session.repository.interface.js';

const EVENT_TTL_SECONDS = 24 * 60 * 60;
const COUNTER_TTL_SECONDS = 48 * 60 * 60;

const EVENT_PREFIX = 'EVENT#AI_ORDER#';
const USER_PREFIX = 'USER#AI_ORDER#';
const GLOBAL_PREFIX = 'GLOBAL#AI_ORDER#';
const SESSION_PREFIX = 'SESSION#AI_ORDER#';

export type TransactionCancellationReason = 'DUPLICATE' | 'GLOBAL' | 'USER';

/**
 * CancellationReasonsの順序はTransactItems（EVENT, GLOBAL, USER）と一致する。
 */
export function classifyTransactionCancellation(
  reasons: Array<{ Code?: string }> | undefined,
): TransactionCancellationReason | null {
  if (reasons?.[0]?.Code === 'ConditionalCheckFailed') return 'DUPLICATE';
  if (reasons?.[1]?.Code === 'ConditionalCheckFailed') return 'GLOBAL';
  if (reasons?.[2]?.Code === 'ConditionalCheckFailed') return 'USER';
  return null;
}

export interface DynamoAiSessionRepositoryOptions {
  tableName: string;
  client: DynamoDBDocumentClient;
}

/**
 * DynamoDBを使ったAIセッション/入力重複排除/日次上限のrepository。
 * テーブルはパーティションキー`pk`（String）のみ、TTL属性`expiresAt`（epoch秒）を持つ。
 */
export class DynamoAiSessionRepository implements AiSessionRepository {
  private readonly tableName: string;
  private readonly client: DynamoDBDocumentClient;

  constructor(options: DynamoAiSessionRepositoryOptions) {
    this.tableName = options.tableName;
    this.client = options.client;
  }

  static fromEnv(tableName: string, region: string | undefined): DynamoAiSessionRepository {
    const base = new DynamoDBClient(region ? { region } : {});
    return new DynamoAiSessionRepository({
      tableName,
      client: DynamoDBDocumentClient.from(base, {
        marshallOptions: { removeUndefinedValues: true },
      }),
    });
  }

  async beginInput(params: BeginInputParams): Promise<BeginInputResult> {
    const nowSeconds = Math.floor(params.now.getTime() / 1000);
    const counterTtl = nowSeconds + COUNTER_TTL_SECONDS;
    const iso = params.now.toISOString();
    try {
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              // [0] 入力重複排除
              Put: {
                TableName: this.tableName,
                Item: {
                  pk: `${EVENT_PREFIX}${params.requestId}`,
                  actorId: params.actorId,
                  sessionId: params.sessionId,
                  status: 'processing',
                  attemptCount: 1,
                  createdAt: iso,
                  updatedAt: iso,
                  expiresAt: nowSeconds + EVENT_TTL_SECONDS,
                },
                ConditionExpression: 'attribute_not_exists(pk)',
              },
            },
            {
              // [1] 全体日次カウント
              Update: {
                TableName: this.tableName,
                Key: { pk: `${GLOBAL_PREFIX}${params.dateKey}` },
                UpdateExpression: 'SET expiresAt = :ttl ADD #count :one',
                ConditionExpression: 'attribute_not_exists(#count) OR #count < :limit',
                ExpressionAttributeNames: { '#count': 'count' },
                ExpressionAttributeValues: {
                  ':one': 1,
                  ':ttl': counterTtl,
                  ':limit': params.globalLimit,
                },
              },
            },
            {
              // [2] ユーザー日次カウント
              Update: {
                TableName: this.tableName,
                Key: { pk: `${USER_PREFIX}${params.actorId}#${params.dateKey}` },
                UpdateExpression: 'SET expiresAt = :ttl ADD #count :one',
                ConditionExpression: 'attribute_not_exists(#count) OR #count < :limit',
                ExpressionAttributeNames: { '#count': 'count' },
                ExpressionAttributeValues: {
                  ':one': 1,
                  ':ttl': counterTtl,
                  ':limit': params.userLimit,
                },
              },
            },
          ],
        }),
      );
      return { allowed: true };
    } catch (error) {
      if (error instanceof TransactionCanceledException) {
        const reason = classifyTransactionCancellation(error.CancellationReasons);
        if (reason === 'DUPLICATE') return { allowed: false, reason: 'DUPLICATE' };
        if (reason === 'GLOBAL') return { allowed: false, reason: 'GLOBAL' };
        if (reason === 'USER') return { allowed: false, reason: 'USER' };
      }
      throw error;
    }
  }

  async getEvent(requestId: string): Promise<AiOrderEvent | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: `${EVENT_PREFIX}${requestId}` },
        ConsistentRead: true,
      }),
    );
    const item = result.Item;
    if (!item) return null;
    const status = item.status;
    return {
      actorId: String(item.actorId ?? ''),
      sessionId: String(item.sessionId ?? ''),
      status:
        status === 'completed' || status === 'failed' || status === 'processing'
          ? (status as AiOrderEventStatus)
          : 'processing',
      attemptCount: Number(item.attemptCount ?? 0),
      response: typeof item.response === 'string' ? item.response : null,
      updatedAt: String(item.updatedAt ?? ''),
    };
  }

  async markEventProcessing(params: MarkEventProcessingParams): Promise<boolean> {
    try {
      await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { pk: `${EVENT_PREFIX}${params.requestId}` },
          UpdateExpression:
            'SET #status = :processing, sessionId = :sessionId, updatedAt = :now ADD attemptCount :one',
          ConditionExpression:
            'actorId = :actor AND (attribute_not_exists(attemptCount) OR attemptCount < :max)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':processing': 'processing',
            ':sessionId': params.sessionId,
            ':now': params.now.toISOString(),
            ':actor': params.actorId,
            ':max': params.maxAttempts,
            ':one': 1,
          },
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) {
        return false;
      }
      throw error;
    }
  }

  async markEventCompleted(requestId: string, response: string, now: Date): Promise<void> {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { pk: `${EVENT_PREFIX}${requestId}` },
        UpdateExpression: 'SET #status = :completed, #response = :response, updatedAt = :now',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeNames: { '#status': 'status', '#response': 'response' },
        ExpressionAttributeValues: {
          ':completed': 'completed',
          ':response': response,
          ':now': now.toISOString(),
        },
      }),
    );
  }

  async markEventFailed(requestId: string, now: Date): Promise<void> {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { pk: `${EVENT_PREFIX}${requestId}` },
        UpdateExpression: 'SET #status = :failed, updatedAt = :now',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':failed': 'failed', ':now': now.toISOString() },
      }),
    );
  }

  async getSession(sessionId: string): Promise<AiOrderSession | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: `${SESSION_PREFIX}${sessionId}` },
        ConsistentRead: true,
      }),
    );
    const item = result.Item;
    if (!item) return null;
    return toSession(item);
  }

  async createSession(session: AiOrderSession): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: toItem(session),
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  }

  async updateSession(
    session: AiOrderSession,
    expectedRevision: number,
  ): Promise<'saved' | 'conflict'> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: toItem(session),
          ConditionExpression: '#revision = :expected',
          ExpressionAttributeNames: { '#revision': 'revision' },
          ExpressionAttributeValues: { ':expected': expectedRevision },
        }),
      );
      return 'saved';
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) {
        return 'conflict';
      }
      throw error;
    }
  }
}

function toItem(session: AiOrderSession): Record<string, unknown> {
  // DynamoDBはundefinedを保存できないため、JSON経由で取り除く。
  return JSON.parse(JSON.stringify(session)) as Record<string, unknown>;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function toSession(item: Record<string, unknown>): AiOrderSession {
  const observed = (item.observedIds ?? {}) as Record<string, unknown>;
  const status = item.status;
  return {
    sessionId: String(item.sessionId ?? ''),
    actorId: String(item.actorId ?? ''),
    actorUserId: String(item.actorUserId ?? ''),
    status: typeof status === 'string' ? (status as AiOrderSession['status']) : 'running',
    revision: Number(item.revision ?? 0),
    stepCount: Number(item.stepCount ?? 0),
    messages: Array.isArray(item.messages) ? (item.messages as AiOrderSession['messages']) : [],
    pendingToolCalls: Array.isArray(item.pendingToolCalls)
      ? (item.pendingToolCalls as AiOrderSession['pendingToolCalls'])
      : [],
    observedIds: {
      customerIds: toStringArray(observed.customerIds),
      addressIds: toStringArray(observed.addressIds),
      productIds: toStringArray(observed.productIds),
    },
    draft: (item.draft ?? null) as AiOrderSession['draft'],
    orderId: item.orderId == null ? null : String(item.orderId),
    orderNo: item.orderNo == null ? null : String(item.orderNo),
    createdAt: String(item.createdAt ?? ''),
    updatedAt: String(item.updatedAt ?? ''),
    expiresAt: Number(item.expiresAt ?? 0),
  };
}

import { randomUUID } from 'node:crypto';
import type { Actor } from '../domain/entities/actor.entity.js';
import type {
  AiOrderEvent,
  AiOrderLimits,
  AiOrderSession,
} from '../domain/entities/ai-order.entity.js';
import type { AiOrderClient, AiOrderModelCall } from '../domain/gateways/ai-order-client.interface.js';
import type { AiSessionRepository } from '../domain/repositories/ai-session.repository.interface.js';
import {
  AiLimitExceededError,
  AiRequestInProgressError,
  AiSessionNotFoundError,
  AiSessionRevisionConflictError,
  AiUpstreamError,
  BusinessRuleViolationError,
  DomainError,
  ValidationError,
} from '../domain/errors/domain.error.js';
import type {
  AgentNextRequest,
  AgentNextResponse,
  AiChatMessage,
  AiOrderCompleteRequest,
  AiOrderResultsRequest,
  AiOrderSessionSnapshot,
  PendingQuestion,
  ToolCall,
  ToolResult,
} from '../../shared/ai-order.types.js';
import {
  agentNextResponseSchema,
  isKnownToolName,
  parseToolArgs,
  toolResultSchema,
} from '../../shared/ai-order.schemas.js';
import { AI_ORDER_SYSTEM_PROMPT } from '../ai/ai-order-system-prompt.js';
import { todayInTokyo } from '../config/date.js';
import { normalizeAiAssistantMessage } from '../../shared/ai-assistant-message.js';

export interface AiOrderServiceOptions extends AiOrderLimits {
  /** processingのまま残ったEVENTを再実行できるまでの時間 */
  retryWindowMs?: number;
  now?: () => Date;
}

const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 4000;
const MAX_SESSION_BYTES = 300_000;
const MAX_ATTEMPTS = 2;

export class AiOrderService {
  private readonly clock: () => Date;
  private readonly retryWindowMs: number;

  constructor(
    private readonly client: AiOrderClient,
    private readonly sessions: AiSessionRepository,
    private readonly options: AiOrderServiceOptions,
  ) {
    this.clock = options.now ?? (() => new Date());
    this.retryWindowMs = options.retryWindowMs ?? 30_000;
  }

  async next(actor: Actor, request: AgentNextRequest): Promise<AgentNextResponse> {
    try {
      if (request.input !== undefined) {
        return await this.handleInput(actor, request, request.input);
      }
      return await this.handleResults(actor, request);
    } catch (error) {
      this.logError(actor, request, error);
      throw error;
    }
  }

  async recordResults(actor: Actor, request: AiOrderResultsRequest): Promise<AiOrderSessionSnapshot> {
    const now = this.clock();
    const session = await this.requireSession(request.sessionId, actor);
    if (request.revision !== session.revision) {
      throw new AiSessionRevisionConflictError();
    }
    const consumed = this.consumeResults(session, request.results, now);
    let sawDraft = false;
    let sawDraftFailure = false;
    for (const { call, result } of consumed) {
      if ((call.name === 'prepareOrderDraft' || call.name === 'preparePurchaseOrderDocumentDraft') && result.ok) {
        const data = (result.data ?? {}) as { applied?: unknown };
        if (data.applied !== false) {
          sawDraft = true;
          session.messages.push({
            id: randomUUID(),
            role: 'assistant',
            content: call.name === 'preparePurchaseOrderDocumentDraft'
              ? '端末内で発注データを照合し、発注書へ反映しました。内容を確認してから保存してください。'
              : '端末内で受注下書きを照合しました。内容を確認してから登録してください。',
            createdAt: now.toISOString(),
          });
        }
      } else if ((call.name === 'prepareOrderDraft' || call.name === 'preparePurchaseOrderDocumentDraft') && !result.ok) {
        sawDraftFailure = true;
      }
    }
    session.status = sawDraft
      ? 'awaiting_approval'
      : sawDraftFailure || consumed.some((entry) => entry.call.name === 'askUser')
        ? 'needs_input'
        : 'running';
    this.touch(session, now, session.revision + 1);
    const saved = await this.sessions.updateSession(session, request.revision);
    if (saved === 'conflict') {
      throw new AiSessionRevisionConflictError();
    }
    return this.toSnapshot(session);
  }

  async getSession(actor: Actor, sessionId: string): Promise<AiOrderSessionSnapshot> {
    return this.toSnapshot(await this.requireSession(sessionId, actor));
  }

  /** 注文書ファイルを先に添付するため、空の会話を開始する（GAP-08）。 */
  async createEmptySession(actor: Actor): Promise<AiOrderSessionSnapshot> {
    const now = this.clock();
    const session = this.newSession(randomUUID(), actor, now);
    session.status = 'needs_input';
    await this.sessions.createSession(session);
    return this.toSnapshot(session);
  }

  async complete(actor: Actor, request: AiOrderCompleteRequest): Promise<AiOrderSessionSnapshot> {
    const now = this.clock();
    const session = await this.requireSession(request.sessionId, actor);
    if (session.status === 'cancelled') {
      throw new BusinessRuleViolationError('中断した会話は完了できません');
    }
    if (session.status === 'completed' && session.orderId === request.orderId) {
      return this.toSnapshot(session);
    }
    session.orderId = request.orderId;
    session.orderNo = request.orderNo;
    session.status = 'completed';
    session.pendingToolCalls = [];
    this.touch(session, now, session.revision + 1);
    const saved = await this.sessions.updateSession(session, session.revision - 1);
    if (saved === 'conflict') {
      throw new AiSessionRevisionConflictError();
    }
    return this.toSnapshot(session);
  }

  async cancel(actor: Actor, sessionId: string): Promise<AiOrderSessionSnapshot> {
    const now = this.clock();
    const session = await this.requireSession(sessionId, actor);
    if (session.status === 'completed') {
      throw new BusinessRuleViolationError('完了した会話は中断できません');
    }
    if (session.status === 'cancelled') {
      return this.toSnapshot(session);
    }
    session.status = 'cancelled';
    session.pendingToolCalls = [];
    this.touch(session, now, session.revision + 1);
    const saved = await this.sessions.updateSession(session, session.revision - 1);
    if (saved === 'conflict') {
      throw new AiSessionRevisionConflictError();
    }
    return this.toSnapshot(session);
  }


  private async handleInput(
    actor: Actor,
    request: AgentNextRequest,
    input: string,
  ): Promise<AgentNextResponse> {
    assertSafeExternalAiInput(input);
    const now = this.clock();
    const existingEvent = await this.sessions.getEvent(request.requestId);
    if (existingEvent) {
      const replayed = await this.replayEvent(actor, request.requestId, existingEvent, now);
      if (replayed) return replayed;
    }

    let session: AiOrderSession | null = null;
    if (request.sessionId) {
      session = await this.requireSession(request.sessionId, actor);
      if (request.revision !== session.revision) {
        throw new AiSessionRevisionConflictError();
      }
    }

    const sessionId = session?.sessionId ?? existingEvent?.sessionId ?? randomUUID();
    if (!existingEvent) {
      const begin = await this.sessions.beginInput({
        requestId: request.requestId,
        sessionId,
        actorId: actor.id,
        dateKey: todayInTokyo(now),
        userLimit: this.options.userDailyLimit,
        globalLimit: this.options.globalDailyLimit,
        now,
      });
      if (!begin.allowed) {
        if (begin.reason === 'DUPLICATE') {
          const raced = await this.sessions.getEvent(request.requestId);
          if (raced) {
            const replayed = await this.replayEvent(actor, request.requestId, raced, now);
            if (replayed) return replayed;
          }
          throw new AiRequestInProgressError();
        }
        throw new AiLimitExceededError(begin.reason === 'USER' ? 'user' : 'global');
      }
    }

    const isNew = session === null;
    const expectedRevision = session?.revision ?? 0;
    if (!session) {
      session = this.newSession(sessionId, actor, now);
    }

    session.messages.push({
      id: randomUUID(),
      role: 'user',
      content: input,
      createdAt: now.toISOString(),
    });
    session.stepCount = 0;
    session.pendingToolCalls = [];
    session.status = 'running';
    this.touch(session, now, session.revision);

    let response: AgentNextResponse;
    try {
      response = await this.runModel(session, request.requestId);
    } catch (error) {
      await this.sessions.markEventFailed(request.requestId, this.clock());
      throw error;
    }

    const saved = isNew
      ? (await this.sessions.createSession(session), 'saved' as const)
      : await this.sessions.updateSession(session, expectedRevision);
    if (saved === 'conflict') {
      await this.sessions.markEventFailed(request.requestId, this.clock());
      throw new AiSessionRevisionConflictError();
    }
    await this.sessions.markEventCompleted(
      request.requestId,
      JSON.stringify(response),
      this.clock(),
    );
    return response;
  }

  private async handleResults(
    actor: Actor,
    request: AgentNextRequest,
  ): Promise<AgentNextResponse> {
    if (!request.sessionId || request.revision === undefined || !request.results) {
      throw new ValidationError('入力内容に誤りがあります');
    }
    const now = this.clock();
    const session = await this.requireSession(request.sessionId, actor);
    if (request.revision !== session.revision) {
      throw new AiSessionRevisionConflictError();
    }
    const expectedRevision = session.revision;
    this.consumeResults(session, request.results, now);
    this.touch(session, now, session.revision);
    const response = await this.runModel(session, request.requestId);
    const saved = await this.sessions.updateSession(session, expectedRevision);
    if (saved === 'conflict') {
      throw new AiSessionRevisionConflictError();
    }
    return response;
  }

  /**
   * 同じrequestIdの再送を再生する。
   * - 完了済み: 保存済み応答を返す（日次カウント・DeepSeek呼び出しなし）
   * - 30秒以内のprocessing: 409
   * - failed/古いprocessing: attemptCount < 2 のときだけ再開を許可
   * 再開する場合は null を返す。
   */
  private async replayEvent(
    actor: Actor,
    requestId: string,
    event: AiOrderEvent,
    now: Date,
  ): Promise<AgentNextResponse | null> {
    if (event.actorId !== actor.id) {
      throw new AiSessionNotFoundError();
    }
    if (event.status === 'completed' && event.response) {
      try {
        const parsed = agentNextResponseSchema.safeParse(JSON.parse(event.response));
        if (parsed.success) {
          return parsed.data;
        }
      } catch {
        // 保存済み応答が壊れている場合は再実行不可として扱う
      }
      throw new AiUpstreamError('保存済みのAI応答を復元できませんでした。');
    }
    if (event.status === 'processing') {
      const updatedAt = Date.parse(event.updatedAt);
      if (Number.isFinite(updatedAt) && now.getTime() - updatedAt < this.retryWindowMs) {
        throw new AiRequestInProgressError();
      }
    }
    if (event.attemptCount >= MAX_ATTEMPTS) {
      throw new AiUpstreamError(
        '前回のAI処理に失敗しました。時間をおいて新しい会話を開始してください。',
      );
    }
    const claimed = await this.sessions.markEventProcessing({
      requestId,
      sessionId: event.sessionId,
      actorId: actor.id,
      now,
      maxAttempts: MAX_ATTEMPTS,
    });
    if (!claimed) {
      throw new AiUpstreamError('前回のAI処理を再開できませんでした。時間をおいて再試行してください。');
    }
    return null;
  }

  private async runModel(session: AiOrderSession, requestId: string): Promise<AgentNextResponse> {
    const startedAt = Date.now();
    const now = this.clock();
    if (session.stepCount >= this.options.maxSteps) {
      const message = 'AIの処理ステップ上限に達しました。内容を分けて再度お試しください。';
      session.status = 'failed';
      session.messages.push({
        id: randomUUID(),
        role: 'assistant',
        content: message,
        createdAt: now.toISOString(),
      });
      this.touch(session, now, session.revision + 1);
      this.log({
        requestId,
        sessionId: session.sessionId,
        actorId: session.actorId,
        status: 'failed',
        durationMs: Date.now() - startedAt,
      });
      return {
        sessionId: session.sessionId,
        revision: session.revision,
        status: 'failed',
        calls: [],
        message,
        done: true,
      };
    }

    const reply = await this.client.nextTurn({ messages: this.buildModelMessages(session) });
    const calls = this.validateModelCalls(reply.calls, session.observedIds);
    const replyText = normalizeAiAssistantMessage(
      reply.text,
      calls.map((call) => call.name),
    );
    const stop = calls.some((call) => call.name === 'prepareOrderDraft' || call.name === 'preparePurchaseOrderDocumentDraft' || call.name === 'askUser');
    const hasDraft = calls.some((call) => call.name === 'prepareOrderDraft' || call.name === 'preparePurchaseOrderDocumentDraft');

    session.messages.push({
      id: randomUUID(),
      role: 'assistant',
      content: replyText,
      createdAt: now.toISOString(),
      ...(calls.length > 0 ? { toolCalls: calls } : {}),
    });
    session.pendingToolCalls = calls;
    session.stepCount += 1;
    session.status =
      calls.length === 0 ? 'needs_input' : stop ? (hasDraft ? 'awaiting_approval' : 'needs_input') : 'running';
    this.touch(session, now, session.revision + 1);

    const response: AgentNextResponse = {
      sessionId: session.sessionId,
      revision: session.revision,
      status: session.status,
      calls,
      ...(replyText ? { message: replyText } : {}),
      done: calls.length === 0 || stop,
    };
    this.log({
      requestId,
      sessionId: session.sessionId,
      actorId: session.actorId,
      status: session.status,
      toolName: calls.map((call) => call.name).join(','),
      durationMs: Date.now() - startedAt,
    });
    return response;
  }

  private buildModelMessages(session: AiOrderSession): AiChatMessage[] {
    const nowIso = this.clock().toISOString();
    let messages = session.messages;
    if (messages.length > MAX_MESSAGES) {
      messages = messages.slice(messages.length - MAX_MESSAGES);
      // assistantのtool_callsと対にならないtoolメッセージを先頭から除く
      while (messages[0]?.role === 'tool') {
        messages = messages.slice(1);
      }
    }
    const normalized = messages.map((message) => ({
      ...message,
      content:
        message.content.length > MAX_MESSAGE_CHARS
          ? message.content.slice(0, MAX_MESSAGE_CHARS)
          : message.content,
    }));
    pruneToolResults(normalized);
    return [
      { id: 'system', role: 'system', content: AI_ORDER_SYSTEM_PROMPT, createdAt: nowIso },
      ...normalized,
    ];
  }

  private validateModelCalls(rawCalls: AiOrderModelCall[], _observed: unknown): ToolCall[] {
    if (rawCalls.length === 0) return [];
    const calls = rawCalls.map((raw) => this.parseModelCall(raw));
    const stopCalls = calls.filter(
      (call) => call.name === 'prepareOrderDraft' || call.name === 'preparePurchaseOrderDocumentDraft' || call.name === 'askUser',
    );
    if (stopCalls.length > 0 && calls.length > 1) {
      throw new AiUpstreamError('AIが確定操作と他の操作を同時に要求しました。');
    }
    return calls;
  }

  private parseModelCall(raw: AiOrderModelCall): ToolCall {
    if (!isKnownToolName(raw.name)) {
      throw new AiUpstreamError('AIが許可されていない操作を要求しました。');
    }
    try {
      return {
        id: raw.id,
        name: raw.name,
        args: parseToolArgs(raw.name, raw.args),
      } as ToolCall;
    } catch {
      throw new AiUpstreamError('AIが生成した操作の引数が不正です。');
    }
  }



  private consumeResults(
    session: AiOrderSession,
    results: ToolResult[],
    now: Date,
  ): Array<{ call: ToolCall; result: ToolResult }> {
    const pending = session.pendingToolCalls;
    if (pending.length === 0) {
      throw new ValidationError('AIの操作結果を受け取る操作がありません');
    }
    if (pending.length !== results.length) {
      throw new ValidationError('AIの操作結果が一致しません');
    }
    const byId = new Map<string, ToolResult>();
    for (const result of results) {
      const parsed = toolResultSchema.safeParse(result);
      if (!parsed.success) {
        throw new ValidationError('AIの操作結果が不正です');
      }
      byId.set(parsed.data.toolCallId, parsed.data as ToolResult);
    }
    const consumed: Array<{ call: ToolCall; result: ToolResult }> = [];
    for (const call of pending) {
      const result = byId.get(call.id);
      if (!result) {
        throw new ValidationError('AIの操作結果が一致しません', { toolCallId: call.id });
      }
      byId.delete(call.id);
      const content = result.ok
        ? JSON.stringify(result.data ?? null)
        : JSON.stringify({ errorCode: result.errorCode ?? 'TOOL_ERROR' });
      session.messages.push({
        id: randomUUID(),
        role: 'tool',
        content,
        createdAt: now.toISOString(),
        toolCallId: call.id,
        toolName: call.name,
      });
      consumed.push({ call, result });
    }
    if (byId.size > 0) {
      throw new ValidationError('未知の操作結果が含まれています');
    }
    session.pendingToolCalls = [];
    return consumed;
  }

  private toSnapshot(session: AiOrderSession): AiOrderSessionSnapshot {
    return {
      sessionId: session.sessionId,
      status: session.status,
      revision: session.revision,
      messages: session.messages.filter(
        (message) => message.role === 'user' || message.role === 'assistant',
      ),
      draft: session.draft,
      pendingQuestion: derivePendingQuestion(session.messages),
      orderId: session.orderId,
      orderNo: session.orderNo,
    };
  }

  private async requireSession(sessionId: string, actor: Actor): Promise<AiOrderSession> {
    const session = await this.sessions.getSession(sessionId);
    if (!session || session.actorId !== actor.id) {
      throw new AiSessionNotFoundError();
    }
    return session;
  }

  private newSession(sessionId: string, actor: Actor, now: Date): AiOrderSession {
    const iso = now.toISOString();
    return {
      sessionId,
      actorId: actor.id,
      actorUserId: actor.userId,
      status: 'running',
      revision: 0,
      stepCount: 0,
      messages: [],
      pendingToolCalls: [],
      observedIds: { customerIds: [], addressIds: [], productIds: [] },
      draft: null,
      orderId: null,
      orderNo: null,
      createdAt: iso,
      updatedAt: iso,
      expiresAt: Math.floor(now.getTime() / 1000) + this.options.sessionTtlSeconds,
    };
  }

  private touch(session: AiOrderSession, now: Date, revision: number): void {
    session.revision = revision;
    session.updatedAt = now.toISOString();
    session.expiresAt = Math.floor(now.getTime() / 1000) + this.options.sessionTtlSeconds;
  }

  private log(entry: {
    requestId: string;
    sessionId: string;
    actorId: string;
    status: string;
    toolName?: string;
    durationMs: number;
    errorCode?: string;
  }): void {
    console.info(
      '[ai-order]',
      JSON.stringify({
        requestId: entry.requestId,
        sessionId: entry.sessionId,
        actorId: entry.actorId,
        status: entry.status,
        toolName: entry.toolName,
        durationMs: entry.durationMs,
        errorCode: entry.errorCode,
      }),
    );
  }

  private logError(actor: Actor, request: AgentNextRequest, error: unknown): void {
    console.info(
      '[ai-order]',
      JSON.stringify({
        requestId: request.requestId,
        sessionId: request.sessionId ?? null,
        actorId: actor.id,
        status: 'error',
        durationMs: 0,
        errorCode: error instanceof DomainError ? error.code : 'INTERNAL_ERROR',
      }),
    );
  }
}

/** DeepSeekへ送る前に、誤入力されやすい機微情報をサーバー側でも拒否する。 */
function assertSafeExternalAiInput(input: string): void {
  const prohibited = [
    /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/u,
    /(?:\+?81[-\s]?)?0\d{1,4}[-\s]?\d{1,4}[-\s]?\d{3,4}/u,
    /(?:〒\s*)?\d{3}[-ー]\d{4}/u,
    /(?:東京都|北海道|(?:京都|大阪)府|.{2,3}県).{0,40}(?:市|区|町|村)/u,
    /(患者|医師|口座|振込先|住所|メールアドレス|備考|パスワード|API\s*キー)/iu,
  ];
  if (prohibited.some((pattern) => pattern.test(input))) {
    throw new ValidationError(
      '住所・電話番号・メールアドレス・患者/医師情報・支払情報・備考などはAIへ送信できません。該当情報を削除して再入力してください。',
    );
  }
}

function derivePendingQuestion(messages: AiChatMessage[]): PendingQuestion | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== 'assistant' || !message.toolCalls) continue;
    for (const call of message.toolCalls) {
      if (call.name !== 'askUser') continue;
      const resolved = messages.some(
        (candidate) => candidate.role === 'tool' && candidate.toolCallId === call.id,
      );
      if (!resolved) {
        return { question: call.args.question, choices: call.args.choices };
      }
    }
    return null;
  }
  return null;
}

/**
 * 1 item 300KBを超えないよう、古いTool結果を決定的なメタデータへ置き換える。
 * AIによる要約は行わない。
 */
function pruneToolResults(messages: AiChatMessage[]): void {
  const byteLength = () => Buffer.byteLength(JSON.stringify(messages), 'utf8');
  if (byteLength() <= MAX_SESSION_BYTES) return;
  for (const message of messages) {
    if (byteLength() <= MAX_SESSION_BYTES) return;
    if (message.role !== 'tool') continue;
    message.content = JSON.stringify({
      toolName: message.toolName,
      resultCount: countResultItems(message.content),
      pruned: true,
    });
  }
}

function countResultItems(content: string): number {
  try {
    const parsed = JSON.parse(content) as { items?: unknown };
    return Array.isArray(parsed.items) ? parsed.items.length : 0;
  } catch {
    return 0;
  }
}


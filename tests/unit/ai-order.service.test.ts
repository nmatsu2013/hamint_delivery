import { describe, expect, it, vi } from 'vitest';
import { AiOrderService } from '../../src/server/service/ai-order.service';
import type { Actor } from '../../src/server/domain/entities/actor.entity';
import type {
  AiOrderEvent,
  AiOrderSession,
  BeginInputParams,
  BeginInputResult,
  MarkEventProcessingParams,
} from '../../src/server/domain/entities/ai-order.entity';
import type {
  AiOrderClient,
  AiOrderClientReply,
} from '../../src/server/domain/gateways/ai-order-client.interface';
import type { AiSessionRepository } from '../../src/server/domain/repositories/ai-session.repository.interface';
import { AiTimeoutError } from '../../src/server/domain/errors/domain.error';
import type { AiOrderDraft, ToolCall } from '../../src/shared/ai-order.types';

const NOW = new Date('2026-12-08T03:00:00.000Z');
const REQUEST_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SESSION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CUSTOMER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ADDRESS_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PRODUCT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const actor: Actor = { id: 'actor-1', userId: 'hamint_user', role: 'admin' };

class InMemoryAiSessionRepository implements AiSessionRepository {
  events = new Map<string, AiOrderEvent>();
  sessions = new Map<string, AiOrderSession>();
  beginInputCalls = 0;
  limitReason: 'DUPLICATE' | 'GLOBAL' | 'USER' | null = null;

  async beginInput(params: BeginInputParams): Promise<BeginInputResult> {
    this.beginInputCalls += 1;
    if (this.events.has(params.requestId)) return { allowed: false, reason: 'DUPLICATE' };
    if (this.limitReason) return { allowed: false, reason: this.limitReason };
    this.events.set(params.requestId, {
      actorId: params.actorId,
      sessionId: params.sessionId,
      status: 'processing',
      attemptCount: 1,
      response: null,
      updatedAt: params.now.toISOString(),
    });
    return { allowed: true };
  }

  async getEvent(requestId: string): Promise<AiOrderEvent | null> {
    return this.events.get(requestId) ?? null;
  }

  async markEventProcessing(params: MarkEventProcessingParams): Promise<boolean> {
    const event = this.events.get(params.requestId);
    if (!event || event.actorId !== params.actorId || event.attemptCount >= params.maxAttempts) {
      return false;
    }
    event.status = 'processing';
    event.sessionId = params.sessionId;
    event.attemptCount += 1;
    event.updatedAt = params.now.toISOString();
    return true;
  }

  async markEventCompleted(requestId: string, response: string, now: Date): Promise<void> {
    const event = this.events.get(requestId);
    if (event) {
      event.status = 'completed';
      event.response = response;
      event.updatedAt = now.toISOString();
    }
  }

  async markEventFailed(requestId: string, now: Date): Promise<void> {
    const event = this.events.get(requestId);
    if (event) {
      event.status = 'failed';
      event.updatedAt = now.toISOString();
    }
  }

  async getSession(sessionId: string): Promise<AiOrderSession | null> {
    const session = this.sessions.get(sessionId);
    return session ? structuredClone(session) : null;
  }

  async createSession(session: AiOrderSession): Promise<void> {
    this.sessions.set(session.sessionId, structuredClone(session));
  }

  async updateSession(
    session: AiOrderSession,
    expectedRevision: number,
  ): Promise<'saved' | 'conflict'> {
    const current = this.sessions.get(session.sessionId);
    if (!current || current.revision !== expectedRevision) return 'conflict';
    this.sessions.set(session.sessionId, structuredClone(session));
    return 'saved';
  }
}

function createService(
  client: AiOrderClient,
  sessions: InMemoryAiSessionRepository,
  maxSteps = 12,
): AiOrderService {
  return new AiOrderService(client, sessions, {
    userDailyLimit: 20,
    globalDailyLimit: 1000,
    sessionTtlSeconds: 86_400,
    maxSteps,
    now: () => NOW,
  });
}

function fakeClient(...replies: AiOrderClientReply[]): AiOrderClient & { nextTurn: ReturnType<typeof vi.fn> } {
  let index = 0;
  return {
    nextTurn: vi.fn(async () => {
      const reply = replies[Math.min(index, replies.length - 1)];
      index += 1;
      return reply;
    }),
  } as unknown as AiOrderClient & { nextTurn: ReturnType<typeof vi.fn> };
}

function draft(overrides: Partial<AiOrderDraft> = {}): AiOrderDraft {
  return {
    draftId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    customerId: CUSTOMER_ID,
    customerName: 'さくら美容クリニック',
    shipToId: ADDRESS_ID,
    shipToName: '本院',
    orderChannel: 'MAIL',
    lines: [
      {
        productId: PRODUCT_ID,
        productCode: 'P001',
        productName: 'Fiora thread Cog 360',
        quantity: 50,
        orderUnit: '箱',
        unitPrice: 1000,
      },
    ],
    ...overrides,
  };
}

function prepareCall(id = 'call_1') {
  return {
    id,
    name: 'prepareOrderDraft',
    args: {
      customerKeyword: 'さくら',
      orderChannel: 'MAIL',
      lines: [{ productKeyword: 'P001', quantity: 50 }],
    },
  };
}

describe('AiOrderService', () => {
  it('B-01 新規入力で日次カウントを1回進め、DeepSeekを1回呼ぶ', async () => {
    const client = fakeClient({
      text: '顧客を検索します。',
      calls: [prepareCall()],
    });
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(client, sessions);

    const response = await service.next(actor, { requestId: REQUEST_ID, input: '受注をお願い' });

    expect(sessions.beginInputCalls).toBe(1);
    expect(client.nextTurn).toHaveBeenCalledTimes(1);
    expect(response.calls).toHaveLength(1);
    expect(response.calls[0]?.name).toBe('prepareOrderDraft');
    expect(response.done).toBe(true);
    expect(response.status).toBe('awaiting_approval');
    expect(sessions.events.get(REQUEST_ID)?.status).toBe('completed');
    expect(sessions.sessions.size).toBe(1);
  });

  it('英語だけのAI進行メッセージは日本語に補正して保存・返却する', async () => {
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(
      fakeClient({
        text: "I'll check the purchase order data first.",
        calls: [prepareCall()],
      }),
      sessions,
    );

    const response = await service.next(actor, {
      requestId: REQUEST_ID,
      input: '発注番号 po261211-02 を確認して',
    });

    expect(response.message).toBe('端末内で受注内容を照合します。');
    expect(sessions.sessions.get(response.sessionId)?.messages.at(-1)?.content).toBe(
      '端末内で受注内容を照合します。',
    );
  });

  it('発注番号だけで発注書反映を要求し、端末内反映後は承認待ちにする', async () => {
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(
      fakeClient({
        text: "I'll apply the purchase order to the document.",
        calls: [{
          id: 'po_call_1',
          name: 'preparePurchaseOrderDocumentDraft',
          args: { purchaseOrderNo: 'po261211-02' },
        }],
      }),
      sessions,
    );

    const response = await service.next(actor, {
      requestId: REQUEST_ID,
      input: '発注番号 po261211-02 の内容を発注書に反映して',
    });
    expect(response.status).toBe('awaiting_approval');
    expect(response.done).toBe(true);
    expect(response.message).toBe('端末内で発注データを照合し、発注書へ反映します。');

    const snapshot = await service.recordResults(actor, {
      requestId: REQUEST_ID,
      sessionId: response.sessionId,
      revision: response.revision,
      results: [{ toolCallId: 'po_call_1', ok: true, data: { applied: true } }],
    });
    expect(snapshot.status).toBe('awaiting_approval');
    expect(snapshot.messages.at(-1)?.content).toContain('発注書へ反映しました');
  });

  it('B-02 同じrequestIdの再送は日次カウントもDeepSeek呼び出しも増やさない', async () => {
    const client = fakeClient({
      text: null,
      calls: [prepareCall()],
    });
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(client, sessions);

    const first = await service.next(actor, { requestId: REQUEST_ID, input: '受注をお願い' });
    client.nextTurn.mockClear();
    const replay = await service.next(actor, { requestId: REQUEST_ID, input: '受注をお願い' });

    expect(replay.calls).toEqual(first.calls);
    expect(replay.revision).toBe(first.revision);
    expect(client.nextTurn).not.toHaveBeenCalled();
    expect(sessions.beginInputCalls).toBe(1);
  });

  it('B-03/B-04 上限超過時は429相当のエラーにし、DeepSeekを呼ばない', async () => {
    for (const reason of ['USER', 'GLOBAL'] as const) {
      const client = fakeClient({ text: null, calls: [] });
      const sessions = new InMemoryAiSessionRepository();
      sessions.limitReason = reason;
      const service = createService(client, sessions);

      await expect(
        service.next(actor, { requestId: REQUEST_ID, input: '受注をお願い' }),
      ).rejects.toMatchObject({
        code: reason === 'USER' ? 'AI_USER_LIMIT_EXCEEDED' : 'AI_GLOBAL_LIMIT_EXCEEDED',
      });
      expect(client.nextTurn).not.toHaveBeenCalled();
    }
  });

  it('B-05 他actorのセッションは参照できない', async () => {
    const sessions = new InMemoryAiSessionRepository();
    sessions.sessions.set(SESSION_ID, {
      sessionId: SESSION_ID,
      actorId: 'other-actor',
      actorUserId: 'other',
      status: 'running',
      revision: 1,
      stepCount: 1,
      messages: [],
      pendingToolCalls: [
        {
          id: 'call_1',
          name: 'prepareOrderDraft',
          args: {
            customerKeyword: 'x',
            orderChannel: 'その他',
            lines: [{ productKeyword: 'y', quantity: 1 }],
          },
        } as ToolCall,
      ],
      observedIds: { customerIds: [], addressIds: [], productIds: [] },
      draft: null,
      orderId: null,
      orderNo: null,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      expiresAt: 0,
    });
    const service = createService(fakeClient({ text: null, calls: [] }), sessions);

    await expect(
      service.next(actor, {
        requestId: REQUEST_ID,
        sessionId: SESSION_ID,
        revision: 1,
        results: [{ toolCallId: 'call_1', ok: true, data: { items: [] } }],
      }),
    ).rejects.toMatchObject({ code: 'AI_SESSION_NOT_FOUND' });
  });

  it('B-06 古いrevisionでの更新は409相当のエラーにする', async () => {
    const client = fakeClient(
      { text: null, calls: [prepareCall()] },
      { text: null, calls: [prepareCall('call_2')] },
    );
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(client, sessions);
    await service.next(actor, { requestId: REQUEST_ID, input: '受注' });
    const sessionId = [...sessions.sessions.keys()][0] as string;

    await expect(
      service.next(actor, {
        requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab',
        sessionId,
        revision: 0,
        results: [{ toolCallId: 'call_1', ok: true, data: { items: [] } }],
      }),
    ).rejects.toMatchObject({ code: 'AI_SESSION_REVISION_CONFLICT' });
  });


  it('B-07 未知のToolは502相当のエラーにして実行要求を返さない', async () => {
    const client = fakeClient({ text: null, calls: [{ id: 'c1', name: 'createOrder', args: {} }] });
    const service = createService(client, new InMemoryAiSessionRepository());

    await expect(
      service.next(actor, { requestId: REQUEST_ID, input: '登録して' }),
    ).rejects.toMatchObject({ code: 'AI_UPSTREAM_ERROR' });
  });

  it('B-08 不正なTool引数は502相当のエラーにする', async () => {
    const client = fakeClient({
      text: null,
      calls: [{ id: 'c1', name: 'prepareOrderDraft', args: { customerKeyword: '' } }],
    });
    const service = createService(client, new InMemoryAiSessionRepository());

    await expect(
      service.next(actor, { requestId: REQUEST_ID, input: '検索して' }),
    ).rejects.toMatchObject({ code: 'AI_UPSTREAM_ERROR' });
  });

  it('B-09 askUserと他のToolの同時応答は拒否する', async () => {
    const client = fakeClient({
      text: null,
      calls: [
        { id: 'c1', name: 'askUser', args: { question: 'どちらですか？' } },
        prepareCall('c2'),
      ],
    });
    const service = createService(client, new InMemoryAiSessionRepository());

    await expect(
      service.next(actor, { requestId: REQUEST_ID, input: '登録して' }),
    ).rejects.toMatchObject({ code: 'AI_UPSTREAM_ERROR' });
  });

  it('B-10 汎用DB照会Toolは許可しない', async () => {
    const service = createService(
      fakeClient({ text: null, calls: [{ id: 'c1', name: 'queryBusinessDatabase', args: { sql: 'select * from customers' } }] }),
      new InMemoryAiSessionRepository(),
    );
    await expect(service.next(actor, { requestId: REQUEST_ID, input: '顧客一覧を見せて' }))
      .rejects.toMatchObject({ code: 'AI_UPSTREAM_ERROR' });
  });

  it('B-11 DeepSeekのタイムアウトは504相当にし、セッションを壊さない', async () => {
    const client = { nextTurn: vi.fn(async () => Promise.reject(new AiTimeoutError())) } as unknown as AiOrderClient;
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(client, sessions);

    await expect(
      service.next(actor, { requestId: REQUEST_ID, input: '受注' }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
    expect(sessions.sessions.size).toBe(0);
    expect(sessions.events.get(REQUEST_ID)?.status).toBe('failed');
  });

  it('端末内で下書きを照合した結果は本文を保存せず、承認待ちにする', async () => {
    const client = fakeClient({ text: '下書きを照合します。', calls: [prepareCall('c1')] });
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(client, sessions);
    const first = await service.next(actor, { requestId: REQUEST_ID, input: '受注' });
    const snapshot = await service.recordResults(actor, {
      requestId: REQUEST_ID,
      sessionId: first.sessionId,
      revision: first.revision,
      results: [{ toolCallId: 'c1', ok: true, data: { applied: true } }],
    });

    expect(snapshot.status).toBe('awaiting_approval');
    expect(snapshot.draft).toBeNull();
    expect(JSON.stringify(sessions.sessions.get(first.sessionId)?.messages)).not.toContain(CUSTOMER_ID);
  });

  it('機微情報を含む入力はDeepSeek呼び出し前に拒否する', async () => {
    const client = fakeClient({ text: null, calls: [] });
    const service = createService(client, new InMemoryAiSessionRepository());
    await expect(service.next(actor, {
      requestId: REQUEST_ID,
      input: '連絡先 test@example.com の顧客で受注して',
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(client.nextTurn).not.toHaveBeenCalled();
  });

  it('AIの処理ステップ上限に達したらfailedで停止する', async () => {
    const client = fakeClient({
      text: null,
      calls: [prepareCall('c1')],
    });
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(client, sessions, 1);
    const first = await service.next(actor, { requestId: REQUEST_ID, input: '受注' });

    const second = await service.next(actor, {
      requestId: REQUEST_ID,
      sessionId: first.sessionId,
      revision: first.revision,
      results: [{ toolCallId: 'c1', ok: true, data: { items: [] } }],
    });

    expect(second.status).toBe('failed');
    expect(second.done).toBe(true);
    expect(client.nextTurn).toHaveBeenCalledTimes(1);
  });

  it('同じrequestIdを別actorが使っても保存済み応答を返さない', async () => {
    const sessions = new InMemoryAiSessionRepository();
    const client = fakeClient({ text: null, calls: [] });
    const service = createService(client, sessions);
    await service.next(actor, { requestId: REQUEST_ID, input: '受注' });

    await expect(
      service.next(
        { id: 'actor-2', userId: 'other', role: 'sales' },
        { requestId: REQUEST_ID, input: '受注' },
      ),
    ).rejects.toMatchObject({ code: 'AI_SESSION_NOT_FOUND' });
  });

  it('失敗後の同一requestId再試行は日次カウントを増やさず再開する', async () => {
    const nextTurn = vi
      .fn()
      .mockRejectedValueOnce(new AiTimeoutError())
      .mockResolvedValueOnce({
        text: null,
        calls: [prepareCall('c1')],
      });
    const client = { nextTurn } as unknown as AiOrderClient;
    const sessions = new InMemoryAiSessionRepository();
    const service = createService(client, sessions);

    await expect(
      service.next(actor, { requestId: REQUEST_ID, input: '受注' }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT' });

    const retry = await service.next(actor, { requestId: REQUEST_ID, input: '受注' });

    expect(retry.calls).toHaveLength(1);
    expect(nextTurn).toHaveBeenCalledTimes(2);
    expect(sessions.beginInputCalls).toBe(1);
    expect(sessions.events.get(REQUEST_ID)?.attemptCount).toBe(2);
    expect(sessions.sessions.size).toBe(1);
  });
});


import { useCallback, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../../../lib/apiClient';
import { agentNextResponseSchema } from '../../../../shared/ai-order.schemas';
import type {
  AgentNextResponse,
  AiChatMessage,
  ObservedIds,
  ToolResult,
} from '../../../../shared/ai-order.types';
import {
  cancelAiOrder,
  getAiFeatures,
  getAiOrderSession,
  nextAiOrderStep,
  recordAiOrderResults,
} from '../api/aiOrderApi';
import { executeToolCall } from '../agent/actionExecutor';
import { mergeObservedIds } from '../agent/minimizeToolResult';
import {
  readAiOrderSessionId,
  useAiOrderStore,
  useAiPurchaseOrderDocumentHandoffStore,
} from '../store/aiOrderStore';

const FALLBACK_MAX_STEPS = 12;

function newMessage(role: AiChatMessage['role'], content: string): AiChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
  };
}

function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function toErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'AI_USER_LIMIT_EXCEEDED':
      case 'AI_GLOBAL_LIMIT_EXCEEDED':
        return '本日のAI利用上限に達しました。手動の受注登録はご利用いただけます。';
      case 'AI_TIMEOUT':
      case 'AI_UPSTREAM_ERROR':
        return 'AIに接続できませんでした。時間をおいて再試行してください。';
      case 'AI_SESSION_REVISION_CONFLICT':
        return '別の画面で会話が更新されました。再読み込みします。';
      case 'AI_REQUEST_IN_PROGRESS':
        return 'AIが処理中です。少し待ってから再試行してください。';
      case 'AI_SESSION_NOT_FOUND':
        return 'AIの会話が見つかりません。新しい会話を開始してください。';
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : 'AIの処理に失敗しました。';
}

function isRetryable(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'AI_TIMEOUT' || error.code === 'AI_UPSTREAM_ERROR' || error.status === 0)
  );
}

export interface UseAiOrderAgentResult {
  sendMessage: (input: string) => Promise<void>;
  abort: () => Promise<void>;
  restart: () => void;
}

/**
 * AI受注Agent Controller。
 * /next → Tool実行 → /next(results) のループを回し、停止系Toolだけ/resultsへ記録する。
 */
export function useAiOrderAgent(): UseAiOrderAgentResult {
  const featuresQuery = useQuery({
    queryKey: ['features'],
    queryFn: getAiFeatures,
    staleTime: 60_000,
    retry: false,
  });
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const observedRef = useRef<ObservedIds>({
    customerIds: [],
    addressIds: [],
    productIds: [],
  });

  useEffect(() => {
    const sessionId = readAiOrderSessionId();
    if (!sessionId) return undefined;
    const controller = new AbortController();
    getAiOrderSession(sessionId, controller.signal)
      .then((snapshot) => useAiOrderStore.getState().hydrate(snapshot))
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        if (error instanceof ApiError && error.status === 404) {
          useAiOrderStore.getState().reset();
        }
      });
    return () => controller.abort();
  }, []);

  const restoreLatest = useCallback(async () => {
    const sessionId = useAiOrderStore.getState().sessionId;
    if (!sessionId) return;
    try {
      const snapshot = await getAiOrderSession(sessionId);
      useAiOrderStore.getState().hydrate(snapshot);
    } catch {
      // 復元できなかった場合は現在の表示を維持する
    }
  }, []);

  const runLoop = useCallback(
    async (
      params: { requestId: string; input?: string; results?: ToolResult[] },
      controller: AbortController,
    ): Promise<void> => {
      const maxSteps = featuresQuery.data?.aiOrderMaxSteps ?? FALLBACK_MAX_STEPS;
      let sessionId = useAiOrderStore.getState().sessionId;
      let revision = useAiOrderStore.getState().revision;
      let input = params.input;
      let results = params.results;

      for (let step = 0; step < maxSteps; step += 1) {
        const body = {
          requestId: params.requestId,
          sessionId: sessionId ?? undefined,
          revision: sessionId ? revision : undefined,
          input,
          results,
        };
        let raw: AgentNextResponse;
        try {
          raw = await nextAiOrderStep(body, controller.signal);
        } catch (error) {
          if (isAbortError(error)) throw error;
          if (step === 0 && params.input !== undefined && isRetryable(error)) {
            await sleep(500 + Math.floor(Math.random() * 250));
            raw = await nextAiOrderStep(body, controller.signal);
          } else {
            throw error;
          }
        }

        const parsed = agentNextResponseSchema.safeParse(raw);
        if (!parsed.success) {
          throw new Error('AIの応答形式が不正です。');
        }
        const response = parsed.data;
        sessionId = response.sessionId;
        revision = response.revision;
        const store = useAiOrderStore.getState();
        if (store.sessionId) {
          store.setRevision(revision);
        } else {
          store.setSession(sessionId, revision);
        }
        store.setStatus(response.status);
        if (response.message) {
          store.appendMessage(newMessage('assistant', response.message));
        }

        if (response.calls.length === 0) {
          return;
        }

        const stopCall = response.calls.find(
          (call) =>
            call.name === 'fillOrderForm' ||
            call.name === 'fillPurchaseOrderDocumentForm' ||
            call.name === 'askUser',
        );
        if (stopCall) {
          const execution = await executeToolCall(stopCall, observedRef.current, controller.signal);
          mergeObservedIds(observedRef.current, execution.observed);
          if (execution.stop?.draft) useAiOrderStore.getState().setDraft(execution.stop.draft);
          if (execution.stop?.purchaseDocumentDraft) {
            useAiPurchaseOrderDocumentHandoffStore
              .getState()
              .setDraft(execution.stop.purchaseDocumentDraft);
          }
          if (execution.stop?.question) {
            useAiOrderStore.getState().setPendingQuestion(execution.stop.question);
          }
          const snapshot = await recordAiOrderResults(
            {
              requestId: params.requestId,
              sessionId,
              revision,
              results: [execution.result],
            },
            controller.signal,
          );
          useAiOrderStore.getState().hydrate(snapshot);
          return;
        }

        const executions = await Promise.all(
          response.calls.map((call) =>
            executeToolCall(call, observedRef.current, controller.signal),
          ),
        );
        const toolResults: ToolResult[] = [];
        for (const execution of executions) {
          mergeObservedIds(observedRef.current, execution.observed);
          toolResults.push(execution.result);
        }
        input = undefined;
        results = toolResults;
      }
      throw new Error('AIの処理ステップ上限に達しました。内容を分けて再度お試しください。');
    },
    [featuresQuery.data?.aiOrderMaxSteps],
  );


  const sendMessage = useCallback(
    async (raw: string) => {
      const input = raw.trim();
      if (!input || runningRef.current) return;
      const store = useAiOrderStore.getState();
      runningRef.current = true;
      store.setError(null);
      store.setStatus('running');
      store.setPendingQuestion(null);
      store.appendMessage(newMessage('user', input));
      const requestId = crypto.randomUUID();
      store.setActiveRequestId(requestId);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const pageContext = window.location.pathname.startsWith('/purchase-documents/')
          ? '画面コンテキスト：現在、発注書作成画面を開いています。既存発注の内容を左側へ反映する依頼では、必要なDB情報を確認後、fillPurchaseOrderDocumentFormを使ってください。'
          : '';
        await runLoop(
          { requestId, input: pageContext ? `${pageContext}\n\n担当者入力：${input}` : input },
          controller,
        );
      } catch (error) {
        if (isAbortError(error)) {
          useAiOrderStore.getState().setStatus('cancelled');
        } else {
          useAiOrderStore.getState().setError(toErrorMessage(error));
          useAiOrderStore.getState().setStatus('failed');
          if (error instanceof ApiError && error.code === 'AI_SESSION_REVISION_CONFLICT') {
            await restoreLatest();
          }
        }
      } finally {
        runningRef.current = false;
        abortRef.current = null;
        useAiOrderStore.getState().setActiveRequestId(null);
      }
    },
    [restoreLatest, runLoop],
  );

  const abort = useCallback(async () => {
    abortRef.current?.abort();
    const store = useAiOrderStore.getState();
    const sessionId = store.sessionId;
    store.setStatus('cancelled');
    store.setPendingQuestion(null);
    if (sessionId) {
      try {
        await cancelAiOrder({ sessionId });
      } catch {
        // セッションが既に無い場合は何もしない
      }
    }
  }, []);

  const restart = useCallback(() => {
    abortRef.current?.abort();
    observedRef.current = { customerIds: [], addressIds: [], productIds: [] };
    useAiOrderStore.getState().reset();
  }, []);

  return { sendMessage, abort, restart };
}


import type {
  AiPurchaseOrderDocumentDraft,
  AiOrderDraft,
  ObservedIds,
  PendingQuestion,
  ToolCall,
  ToolResult,
} from '../../../../shared/ai-order.types';
import {
  getCustomerAddresses,
  resolvePrice,
  searchCustomers,
  searchProducts,
} from '../../master/api/masterApi';
import { inspectAiBusinessSchema, queryAiBusinessDatabase } from '../api/aiOrderApi';
import {
  assertReferencedIdsWereObserved,
  collectObservedIds,
  minimizeAddresses,
  minimizeCustomers,
  minimizePrice,
  minimizeProducts,
} from './minimizeToolResult';

export interface ToolExecution {
  result: ToolResult;
  observed: Partial<ObservedIds>;
  /** 下書き・質問を返す停止系Toolの実行結果 */
  stop?: {
    draft?: AiOrderDraft;
    purchaseDocumentDraft?: AiPurchaseOrderDocumentDraft;
    question?: PendingQuestion;
  };
}

/**
 * AIのTool Callを実行する。実行先はTool名のswitchで固定し、
 * AIからURLやHTTPメソッドを受け取らない。
 */
export async function executeToolCall(
  call: ToolCall,
  observed: ObservedIds,
  signal?: AbortSignal,
): Promise<ToolExecution> {
  switch (call.name) {
    case 'inspectBusinessSchema':
      return runReadTool(call, () =>
        withRetry(() => inspectAiBusinessSchema(call.args.table, signal)),
      );
    case 'queryBusinessDatabase':
      return runReadTool(call, () =>
        withRetry(() => queryAiBusinessDatabase(call.args, signal)),
      );
    case 'searchCustomers':
      return runReadTool(call, async () => {
        const response = await withRetry(() =>
          searchCustomers(call.args.keyword, call.args.limit ?? 20, signal),
        );
        return minimizeCustomers(response.items);
      });
    case 'getCustomerAddresses':
      return runReadTool(call, async () => {
        const response = await withRetry(() =>
          getCustomerAddresses(call.args.customerId, signal),
        );
        return minimizeAddresses(response.items);
      });
    case 'searchProducts':
      return runReadTool(call, async () => {
        const response = await withRetry(() =>
          searchProducts(call.args.keyword, call.args.limit ?? 20, signal),
        );
        return minimizeProducts(response.items);
      });
    case 'getPrice':
      return runReadTool(call, async () => {
        const response = await withRetry(() =>
          resolvePrice(call.args.customerId, call.args.productId, undefined, signal),
        );
        return minimizePrice(response);
      });
    case 'fillOrderForm':
      return applyDraft(call, observed);
    case 'fillPurchaseOrderDocumentForm':
      return {
        result: {
          toolCallId: call.id,
          ok: true,
          data: {
            applied: true,
            sourcePurchaseOrderNo: call.args.sourcePurchaseOrderNo ?? null,
          },
        },
        observed: {},
        stop: { purchaseDocumentDraft: call.args },
      };
    case 'askUser':
      return {
        result: { toolCallId: call.id, ok: true, data: { awaitingInput: true } },
        observed: {},
        stop: {
          question: { question: call.args.question, choices: call.args.choices },
        },
      };
    default:
      throw new Error('AIが未知の操作を要求しました。');
  }
}

function applyDraft(call: Extract<ToolCall, { name: 'fillOrderForm' }>, observed: ObservedIds): ToolExecution {
  try {
    assertReferencedIdsWereObserved(call.args, observed);
  } catch (error) {
    return {
      result: {
        toolCallId: call.id,
        ok: false,
        errorCode: 'INVALID_REFERENCE',
        errorMessage: error instanceof Error ? error.message : 'AIの下書きを反映できませんでした。',
      },
      observed: {},
    };
  }
  return {
    result: {
      toolCallId: call.id,
      ok: true,
      data: { applied: true, draftId: call.args.draftId },
    },
    observed: {},
    stop: { draft: call.args },
  };
}

async function runReadTool(
  call: ToolCall,
  work: () => Promise<unknown>,
): Promise<ToolExecution> {
  try {
    const data = await work();
    return {
      result: { toolCallId: call.id, ok: true, data },
      observed: collectObservedIds(call, data),
    };
  } catch (error) {
    if (isAbortError(error)) throw error;
    return {
      result: {
        toolCallId: call.id,
        ok: false,
        errorCode: 'TOOL_ERROR',
        errorMessage: '検索に失敗しました。再試行してください。',
      },
      observed: {},
    };
  }
}

/** 読み取りToolは1回だけ自動再試行する（GETのみ）。 */
async function withRetry<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isAbortError(error)) throw error;
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    return work();
  }
}

function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError';
}

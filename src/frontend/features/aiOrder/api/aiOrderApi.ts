import { api } from '../../../lib/apiClient';
import type {
  AgentNextRequest,
  AgentNextResponse,
  AiFeatures,
  AiOrderCancelRequest,
  AiOrderCompleteRequest,
  AiOrderResultsRequest,
  AiOrderSessionSnapshot,
} from '../../../../shared/ai-order.types';

export function getAiFeatures() {
  return api.get<AiFeatures>('/features');
}

export function nextAiOrderStep(body: AgentNextRequest, signal?: AbortSignal) {
  return api.post<AgentNextResponse>('/ai/order/next', body, { signal });
}

export function recordAiOrderResults(body: AiOrderResultsRequest, signal?: AbortSignal) {
  return api.post<AiOrderSessionSnapshot>('/ai/order/results', body, { signal });
}

export function getAiOrderSession(sessionId: string, signal?: AbortSignal) {
  return api.get<AiOrderSessionSnapshot>(`/ai/order/sessions/${sessionId}`, { signal });
}

export function completeAiOrder(body: AiOrderCompleteRequest) {
  return api.post<AiOrderSessionSnapshot>('/ai/order/complete', body);
}

export function cancelAiOrder(body: AiOrderCancelRequest) {
  return api.post<AiOrderSessionSnapshot>('/ai/order/cancel', body);
}

export function inspectAiBusinessSchema(table?: string, signal?: AbortSignal) {
  const suffix = table ? `?table=${encodeURIComponent(table)}` : '';
  return api.get<{ tables: Array<{ name: string; columns: Array<{ name: string; type: string; nullable: boolean }> }> }>(`/ai/business/schema${suffix}`, { signal });
}

export function queryAiBusinessDatabase(
  body: { sql: string; params?: Array<string | number | boolean | null> },
  signal?: AbortSignal,
) {
  return api.post<{ columns: string[]; rows: Array<Record<string, unknown>>; rowCount: number; truncated: boolean }>('/ai/business/query', body, { signal });
}

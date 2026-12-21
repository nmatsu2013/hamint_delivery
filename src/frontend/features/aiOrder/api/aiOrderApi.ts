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

export function createAiOrderSession() {
  return api.post<AiOrderSessionSnapshot>('/ai/order/sessions', {});
}

export function completeAiOrder(body: AiOrderCompleteRequest) {
  return api.post<AiOrderSessionSnapshot>('/ai/order/complete', body);
}

export function cancelAiOrder(body: AiOrderCancelRequest) {
  return api.post<AiOrderSessionSnapshot>('/ai/order/cancel', body);
}

export interface OrderDocumentAttachment {
  id: string;
  sessionId: string;
  fileName: string;
  mimeType: string;
  size: number;
  status: 'processing' | 'extracted' | 'failed';
  sha256: string;
  extraction: {
    text: string;
    tables: Array<{ rows: string[][] }>;
    warnings: string[];
  } | null;
  error: string | null;
  createdAt: string;
}

export function uploadAiOrderAttachment(sessionId: string, file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return api.postForm<OrderDocumentAttachment>(`/ai/order/sessions/${sessionId}/attachments`, formData);
}

export function deleteAiOrderAttachment(sessionId: string, attachmentId: string) {
  return api.delete<void>(`/ai/order/sessions/${sessionId}/attachments/${attachmentId}`);
}

export function listAiOrderAttachments(sessionId: string) {
  return api.get<{ items: OrderDocumentAttachment[] }>(`/ai/order/sessions/${sessionId}/attachments`);
}

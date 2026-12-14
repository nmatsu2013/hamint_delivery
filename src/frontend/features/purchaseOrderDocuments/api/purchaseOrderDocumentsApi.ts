import { api } from '../../../lib/apiClient';
import type {
  ListResponse,
  PurchaseOrderDocument,
  PurchaseOrderDocumentPayload,
  PurchaseOrderDocumentSummary,
} from '../../../types/api';

export function getPurchaseOrderDocuments(params: { search?: string; status?: string } = {}) {
  const query = new URLSearchParams();
  if (params.search) query.set('search', params.search);
  if (params.status) query.set('status', params.status);
  const suffix = query.toString();
  return api.get<ListResponse<PurchaseOrderDocumentSummary>>(`/purchase-order-documents${suffix ? `?${suffix}` : ''}`);
}

export function getPurchaseOrderDocument(id: string) {
  return api.get<PurchaseOrderDocument>(`/purchase-order-documents/${id}`);
}

export function createPurchaseOrderDocument(payload: PurchaseOrderDocumentPayload) {
  return api.post<PurchaseOrderDocument>('/purchase-order-documents', payload);
}

export function updatePurchaseOrderDocument(id: string, payload: PurchaseOrderDocumentPayload) {
  return api.patch<PurchaseOrderDocument>(`/purchase-order-documents/${id}`, payload);
}

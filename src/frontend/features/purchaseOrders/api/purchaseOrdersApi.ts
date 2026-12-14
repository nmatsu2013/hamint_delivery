import { api } from '../../../lib/apiClient';
import type {
  ListResponse,
  PurchaseOrder,
  PurchaseOrderSummary,
} from '../../../types/api';

export interface PurchaseOrderQuery {
  status?: string;
  customerId?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  limit?: number;
  offset?: number;
}

export function getPurchaseOrders(query: PurchaseOrderQuery = {}) {
  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);
  if (query.customerId) params.set('customerId', query.customerId);
  if (query.orderDateFrom) params.set('orderDateFrom', query.orderDateFrom);
  if (query.orderDateTo) params.set('orderDateTo', query.orderDateTo);
  if (query.limit) params.set('limit', String(query.limit));
  if (query.offset) params.set('offset', String(query.offset));
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return api.get<ListResponse<PurchaseOrderSummary>>(`/purchase-orders${suffix}`);
}

export function getPurchaseOrder(id: string) {
  return api.get<PurchaseOrder>(`/purchase-orders/${id}`);
}

export function deletePurchaseOrder(id: string) {
  return api.delete<void>(`/purchase-orders/${id}`);
}

export function createPurchaseOrdersFromSo(payload: {
  salesOrderLineIds: string[];
  promisedDate?: string;
  note?: string;
}) {
  return api.post<{ items: PurchaseOrder[] }>('/purchase-orders/create-from-so', payload);
}

export function updatePurchaseOrderManagement(
  id: string,
  payload: {
    boxStatus?: string | null;
    packingListStatus?: string | null;
    payoneerSubmittedDate?: string | null;
  },
) {
  return api.patch<PurchaseOrder>(`/purchase-orders/${id}/management`, payload);
}

export function updatePurchaseOrder(
  id: string,
  payload: {
    supplierId: string;
    orderedDate: string;
    promisedDate: string | null;
    status: string;
    currency: string;
    note: string | null;
    boxStatus: string | null;
    packingListStatus: string | null;
    payoneerSubmittedDate: string | null;
    lines: Array<{ id: string; quantity: number; unitCost: number }>;
  },
) {
  return api.patch<PurchaseOrder>(`/purchase-orders/${id}`, payload);
}

export function inspectPurchaseOrderLine(
  purchaseOrderId: string,
  payload: {
    poLineId: string;
    receivedDate: string;
    goodQty: number;
    defectQty: number;
    damagedQty: number;
    lotNo?: string;
    expiryDate?: string;
    manufacturedDate?: string;
    claimStatus?: string;
    claimNote?: string;
  },
) {
  return api.post<{ lot: unknown; orderLineStatus: string }>(
    `/purchase-orders/${purchaseOrderId}/inspect`,
    payload,
  );
}

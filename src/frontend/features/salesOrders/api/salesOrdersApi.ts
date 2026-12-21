import { api } from '../../../lib/apiClient';
import type {
  CreateSalesOrderPayload,
  DashboardKpis,
  ListResponse,
  OrderStatusNote,
  SalesOrder,
  SalesOrderDetail,
  SalesOrderSummary,
  UpdateSalesOrderManagementPayload,
  AuditLog,
} from '../../../types/api';

export interface SalesOrderQuery {
  customer?: string;
  customerId?: string;
  productId?: string;
  requestedDate?: string;
  status?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  purchaseOrderDate?: string;
  arrivalDate?: string;
  receivedDate?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export function getSalesOrders(query: SalesOrderQuery = {}) {
  const params = new URLSearchParams();
  if (query.customer) params.set('customer', query.customer);
  if (query.customerId) params.set('customerId', query.customerId);
  if (query.productId) params.set('productId', query.productId);
  if (query.requestedDate) params.set('requestedDate', query.requestedDate);
  if (query.status) params.set('status', query.status);
  if (query.orderDateFrom) params.set('orderDateFrom', query.orderDateFrom);
  if (query.orderDateTo) params.set('orderDateTo', query.orderDateTo);
  if (query.purchaseOrderDate) params.set('purchaseOrderDate', query.purchaseOrderDate);
  if (query.arrivalDate) params.set('arrivalDate', query.arrivalDate);
  if (query.receivedDate) params.set('receivedDate', query.receivedDate);
  if (query.search) params.set('search', query.search);
  if (query.limit) params.set('limit', String(query.limit));
  if (query.offset) params.set('offset', String(query.offset));
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return api.get<ListResponse<SalesOrderSummary> & { total: number }>(`/sales-orders${suffix}`);
}

export function getDashboardKpis() {
  return api.get<DashboardKpis>('/dashboard/kpis');
}

export function getSalesOrderDetail(id: string) {
  return api.get<SalesOrderDetail>(`/sales-orders/${id}`);
}

export function getSalesOrderHistory(id: string) {
  return api.get<{ items: AuditLog[] }>(`/sales-orders/${id}/history`);
}

export function createSalesOrder(payload: CreateSalesOrderPayload) {
  return api.post<SalesOrder>('/sales-orders', payload);
}

/** AI受注フロー用。同じ下書きの再送でも重複登録しないようIdempotency-Keyを付ける。 */
export function createSalesOrderIdempotent(
  payload: CreateSalesOrderPayload,
  idempotencyKey: string,
) {
  return api.post<SalesOrder>('/sales-orders', payload, {
    headers: { 'Idempotency-Key': idempotencyKey },
  });
}

export function cancelSalesOrder(id: string) {
  return api.patch<SalesOrder>(`/sales-orders/${id}/cancel`, {});
}

export function updateSalesOrderManagement(
  id: string,
  payload: UpdateSalesOrderManagementPayload,
) {
  return api.patch<SalesOrder>(`/sales-orders/${id}/management`, payload);
}

export interface SaveSalesOrderLinePayload {
  productId: string;
  quantity: number;
  orderUnit?: string | null;
  pieceQty?: number | null;
  productNote?: string | null;
}

export function addSalesOrderLine(id: string, payload: SaveSalesOrderLinePayload) {
  return api.post<SalesOrder>(`/sales-orders/${id}/lines`, payload);
}

export function updateSalesOrderLine(
  id: string,
  lineId: string,
  payload: SaveSalesOrderLinePayload,
) {
  return api.patch<SalesOrder>(`/sales-orders/${id}/lines/${lineId}`, payload);
}

export function cancelSalesOrderLines(id: string, lineIds: string[], reason: string) {
  return api.post<SalesOrder>(`/sales-orders/${id}/lines/cancel`, { lineIds, reason });
}

export function addOrderStatusNote(
  id: string,
  payload: { notedOn?: string; content: string },
) {
  return api.post<OrderStatusNote>(`/sales-orders/${id}/notes`, payload);
}

export function deleteOrderStatusNote(orderId: string, noteId: string) {
  return api.delete(`/sales-orders/${orderId}/notes/${noteId}`);
}

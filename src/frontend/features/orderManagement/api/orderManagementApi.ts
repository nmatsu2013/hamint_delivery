import { api } from '../../../lib/apiClient';
import type { ListResponse, OrderManagementRow } from '../../../types/api';

export interface OrderManagementQuery {
  search?: string;
  salesRep?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  alert?: 'unpaid_overdue' | 'undelivered' | 'no_invoice_sent';
  limit?: number;
  offset?: number;
}

export function getOrderManagement(query: OrderManagementQuery = {}) {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.salesRep) params.set('salesRep', query.salesRep);
  if (query.orderDateFrom) params.set('orderDateFrom', query.orderDateFrom);
  if (query.orderDateTo) params.set('orderDateTo', query.orderDateTo);
  if (query.alert) params.set('alert', query.alert);
  if (query.limit) params.set('limit', String(query.limit));
  if (query.offset) params.set('offset', String(query.offset));
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return api.get<ListResponse<OrderManagementRow>>(`/order-management${suffix}`);
}

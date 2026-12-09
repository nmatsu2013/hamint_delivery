import { api } from '../../../lib/apiClient';
import type {
  CreateQuotationPayload,
  ListResponse,
  Quotation,
  QuotationSummary,
  SalesOrder,
  UpdateQuotationPayload,
} from '../../../types/api';

export interface QuotationQuery {
  customerId?: string;
  search?: string;
  status?: '未送付' | '送付済' | '受注済';
  limit?: number;
  offset?: number;
}

export function getQuotations(query: QuotationQuery = {}) {
  const params = new URLSearchParams();
  if (query.customerId) params.set('customerId', query.customerId);
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.limit) params.set('limit', String(query.limit));
  if (query.offset) params.set('offset', String(query.offset));
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return api.get<ListResponse<QuotationSummary>>(`/quotations${suffix}`);
}

export function getQuotation(id: string) {
  return api.get<Quotation>(`/quotations/${id}`);
}

export function createQuotation(payload: CreateQuotationPayload) {
  return api.post<Quotation>('/quotations', payload);
}

export function updateQuotation(id: string, payload: UpdateQuotationPayload) {
  return api.patch<Quotation>(`/quotations/${id}`, payload);
}

export function convertQuotationToOrder(
  id: string,
  payload: { shipToId: string; orderDate?: string; orderChannel?: string | null },
) {
  return api.post<SalesOrder>(`/quotations/${id}/convert`, payload);
}

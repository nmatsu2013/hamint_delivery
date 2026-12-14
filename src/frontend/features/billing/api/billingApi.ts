import { api } from '../../../lib/apiClient';
import type { Invoice, InvoiceAmountHistory, InvoiceSummary, ListResponse } from '../../../types/api';

export function getInvoices(
  params: {
    status?: string;
    customerId?: string;
    orderDateFrom?: string;
    orderDateTo?: string;
    invoiceType?: 'per_order' | 'monthly';
    billingMonth?: string;
    unsent?: boolean;
    limit?: number;
    offset?: number;
  } = {},
) {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.customerId) query.set('customerId', params.customerId);
  if (params.orderDateFrom) query.set('orderDateFrom', params.orderDateFrom);
  if (params.orderDateTo) query.set('orderDateTo', params.orderDateTo);
  if (params.invoiceType) query.set('invoiceType', params.invoiceType);
  if (params.billingMonth) query.set('billingMonth', params.billingMonth);
  if (params.unsent !== undefined) query.set('unsent', String(params.unsent));
  if (params.limit) query.set('limit', String(params.limit));
  if (params.offset) query.set('offset', String(params.offset));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return api.get<ListResponse<InvoiceSummary>>(`/invoices${suffix}`);
}

export function getInvoice(id: string) {
  return api.get<Invoice>(`/invoices/${id}`);
}

export function getInvoiceAmountHistory(id: string) {
  return api.get<InvoiceAmountHistory[]>(`/invoices/${id}/amount-history`);
}

export function deleteInvoice(id: string) {
  return api.delete<void>(`/invoices/${id}`);
}

export function createInvoice(payload: {
  salesOrderId: string;
  invoiceDate?: string;
  dueDate?: string;
}) {
  return api.post<Invoice>('/invoices', payload);
}

export function createMonthlyInvoice(payload: {
  customerId: string;
  billingMonth: string;
  invoiceDate?: string;
}) {
  return api.post<Invoice>('/invoices/monthly', payload);
}

export function updateInvoiceSending(
  id: string,
  payload: {
    amount?: number;
    sentDate?: string | null;
    sendMethod?: string | null;
    documentUrl?: string | null;
    paymentNotifiedDate?: string | null;
    paymentAlertDate?: string | null;
    dueDate?: string | null;
  },
) {
  return api.patch<Invoice>(`/invoices/${id}/sending`, payload);
}

export function updateInvoicePaymentStatus(
  invoiceId: string,
  payload: {
    toStatus: 'unpaid' | 'notified' | 'hold_info_required' | 'hold_normal' | 'paid' | 'cancelled';
    changedOn?: string;
    correction?: boolean;
    note?: string;
  },
) {
  return api.patch<Invoice>(`/invoices/${invoiceId}/payment-status`, payload);
}

export function recordPayment(
  invoiceId: string,
  payload: { paidAmount: number; paidDate: string; method?: string; fee?: number },
) {
  return api.post<{ invoice: Invoice; completedSalesOrderIds: string[] }>(
    `/invoices/${invoiceId}/payments`,
    payload,
  );
}

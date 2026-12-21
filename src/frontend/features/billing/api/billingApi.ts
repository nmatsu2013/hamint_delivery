import { api } from '../../../lib/apiClient';
import type {
  BillingAccount,
  Invoice,
  InvoiceAmountHistory,
  InvoiceDocument,
  InvoiceSendHistory,
  InvoiceSummary,
  ListResponse,
} from '../../../types/api';

export function getInvoices(
  params: {
    status?: string;
    customerId?: string;
    billingAccountId?: string;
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
  if (params.billingAccountId) query.set('billingAccountId', params.billingAccountId);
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
  currency?: 'JPY' | 'USD' | 'KRW';
  applyAnnualQuantityDiscount?: boolean;
}) {
  return api.post<Invoice>('/invoices', payload);
}

export function previewInvoice(payload: {
  salesOrderId: string;
  invoiceDate?: string;
  currency: 'JPY' | 'USD' | 'KRW';
  applyAnnualQuantityDiscount?: boolean;
}) {
  return api.post<{
    subtotal: number;
    tax: number;
    total: number;
    currency: string;
    conversions: Array<{ sourceCurrency: string; targetCurrency: string; rate: number }>;
  }>('/invoices/preview', payload);
}

export function createMonthlyInvoice(payload: {
  customerId?: string;
  billingAccountId?: string;
  billingMonth: string;
  invoiceDate?: string;
  currency?: 'JPY' | 'USD' | 'KRW';
  applyAnnualQuantityDiscount?: boolean;
}) {
  return api.post<Invoice>('/invoices/monthly', payload);
}

export function getBillingAccountsForInvoices() {
  return api.get<{ items: BillingAccount[] }>('/billing-accounts');
}

export function getInvoiceDocuments(invoiceId: string) {
  return api.get<{ items: InvoiceDocument[] }>(`/invoices/${invoiceId}/documents`);
}

export function generateInvoiceDocument(invoiceId: string, note?: string | null) {
  return api.post<InvoiceDocument>(`/invoices/${invoiceId}/documents`, { note: note ?? null });
}

export function getInvoiceDocument(invoiceId: string, documentId: string) {
  return api.get<InvoiceDocument>(`/invoices/${invoiceId}/documents/${documentId}`);
}

export function getInvoiceSendHistory(invoiceId: string) {
  return api.get<{ items: InvoiceSendHistory[] }>(`/invoices/${invoiceId}/send-history`);
}

export function addInvoiceSendHistory(
  invoiceId: string,
  payload: {
    invoiceDocumentId?: string | null;
    sentAt?: string;
    sendMethod?: string | null;
    destination?: string | null;
    note?: string | null;
  },
) {
  return api.post<InvoiceSendHistory>(`/invoices/${invoiceId}/send-history`, payload);
}

export function updateInvoiceSending(
  id: string,
  payload: {
    amount?: number;
    changeReason?: string;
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

export function updatePayment(
  invoiceId: string,
  paymentId: string,
  payload: { paidAmount: number; paidDate: string; method?: string; fee?: number; reason: string },
) {
  return api.patch<Invoice>(`/invoices/${invoiceId}/payments/${paymentId}`, payload);
}

export function cancelPayment(invoiceId: string, paymentId: string, reason: string) {
  return api.post<Invoice>(`/invoices/${invoiceId}/payments/${paymentId}/cancel`, { reason });
}

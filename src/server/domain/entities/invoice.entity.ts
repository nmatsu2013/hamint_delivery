import type { InvoiceStatus, InvoiceType, PaymentStatus } from './status.js';

export interface InvoicePaymentStatusHistoryEntity {
  id: string;
  invoiceId: string;
  fromStatus: PaymentStatus;
  toStatus: PaymentStatus;
  changedOn: string;
  isCorrection: boolean;
  note: string | null;
  paymentImportRowId: string | null;
  createdAt: string;
  createdBy: string | null;
}

export interface InvoiceAmountHistoryEntity {
  id: string;
  invoiceId: string;
  previousAmount: number;
  newAmount: number;
  currency: string;
  note: string | null;
  changedAt: string;
  changedBy: string | null;
}

export interface InvoiceLineEntity {
  id: string;
  invoiceId: string;
  salesOrderLineId: string | null;
  shipmentLineId: string | null;
  amount: number;
  currency: string;
  productName?: string;
  quantity?: number;
  isActive: boolean;
}

export interface PaymentEntity {
  id: string;
  invoiceId: string;
  paidDate: string;
  paidAmount: number;
  currency: string;
  method: string | null;
  fee: number | null;
  isActive: boolean;
}

export interface InvoiceEntity {
  id: string;
  invoiceNo: string;
  customerId: string;
  customerName?: string;
  invoiceDate: string;
  dueDate: string | null;
  invoiceType: InvoiceType;
  billingMonth: string | null;
  closingDate: string | null;
  sentDate: string | null;
  sendMethod: string | null;
  paymentNotifiedDate: string | null;
  documentUrl: string | null;
  paymentAlertDate: string | null;
  amount: number;
  currency: string;
  status: InvoiceStatus;
  paymentStatus: PaymentStatus;
  paymentStatusLabel: string;
  isActive: boolean;
  lines: InvoiceLineEntity[];
  payments: PaymentEntity[];
  paidAmount: number;
  unpaidAmount: number;
  salesOrderIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceSummaryEntity {
  id: string;
  invoiceNo: string;
  customerName: string;
  invoiceDate: string;
  dueDate: string | null;
  invoiceType: InvoiceType;
  billingMonth: string | null;
  sentDate: string | null;
  sendMethod: string | null;
  paymentNotifiedDate: string | null;
  paymentAlertDate: string | null;
  documentUrl: string | null;
  amount: number;
  currency: string;
  status: InvoiceStatus;
  paymentStatus: PaymentStatus;
  paymentStatusLabel: string;
  paidAmount: number;
  unpaidAmount: number;
  orderNos: string[];
}

export interface CreateInvoiceInput {
  salesOrderId: string;
  invoiceDate?: string;
  dueDate?: string;
}

export interface CreateMonthlyInvoiceInput {
  customerId: string;
  billingMonth: string;
  invoiceDate?: string;
}

export interface UpdateInvoiceSendingInput {
  amount?: number;
  sentDate?: string | null;
  sendMethod?: string | null;
  documentUrl?: string | null;
  paymentNotifiedDate?: string | null;
  paymentAlertDate?: string | null;
  dueDate?: string | null;
}

export interface RecordPaymentInput {
  invoiceId: string;
  paidAmount: number;
  paidDate: string;
  method?: string;
  fee?: number;
}

export interface RecordPaymentResult {
  invoice: InvoiceEntity;
  completedSalesOrderIds: string[];
}

export interface UpdatePaymentStatusInput {
  toStatus: PaymentStatus;
  changedOn?: string;
  note?: string;
  correction?: boolean;
  paymentImportRowId?: string;
}

import type {
  InvoiceEntity,
  InvoiceAmountHistoryEntity,
  InvoiceLineEntity,
  InvoicePaymentStatusHistoryEntity,
  InvoiceSummaryEntity,
  PaymentEntity,
  UpdateInvoiceSendingInput,
} from '../entities/invoice.entity.js';
import type { SalesOrderLineEntity } from '../entities/sales-order.entity.js';
import type { InvoiceType, PaymentStatus } from '../entities/status.js';

export interface InvoiceListParams {
  status?: string;
  customerId?: string;
  billingAccountId?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  invoiceType?: InvoiceType;
  billingMonth?: string;
  unsent?: boolean;
  limit: number;
  offset: number;
}

export interface UninvoicedOrderLine extends SalesOrderLineEntity {
  currency: string;
  customerId: string;
}

export interface IInvoiceRepository {
  findById(id: string): Promise<InvoiceEntity | null>;
  findByInvoiceNo(invoiceNo: string): Promise<InvoiceEntity | null>;
  findBySalesOrderId(salesOrderId: string): Promise<InvoiceEntity[]>;
  findUnpaidByCustomerAndAmount(customerId:string,amount:number):Promise<InvoiceEntity[]>;
  findMonthlyByCustomerAndMonth(
    customerId: string,
    billingMonthFirstDay: string,
  ): Promise<InvoiceEntity | null>;
  findMonthlyByBillingAccountAndMonth(
    billingAccountId: string,
    billingMonthFirstDay: string,
  ): Promise<InvoiceEntity | null>;
  findUninvoicedLinesByCustomerAndPeriod(
    customerId: string,
    from: string,
    to: string,
  ): Promise<UninvoicedOrderLine[]>;
  findUninvoicedLinesByBillingAccountAndPeriod(
    billingAccountId: string,
    from: string,
    to: string,
  ): Promise<UninvoicedOrderLine[]>;
  generateInvoiceNo(date: Date): Promise<string>;
  save(invoice: InvoiceEntity, lines: InvoiceLineEntity[]): Promise<void>;
  updateStatus(id: string, status: string, actorId?: string): Promise<void>;
  updatePaymentStatus(id: string, status: PaymentStatus, changedOn: string, actorId?: string): Promise<void>;
  savePaymentStatusHistory(history: InvoicePaymentStatusHistoryEntity): Promise<void>;
  listPaymentStatusHistory(invoiceId: string): Promise<InvoicePaymentStatusHistoryEntity[]>;
  saveAmountHistory(history: InvoiceAmountHistoryEntity): Promise<void>;
  listAmountHistory(invoiceId: string): Promise<InvoiceAmountHistoryEntity[]>;
  updateSending(
    id: string,
    input: UpdateInvoiceSendingInput,
    actorId?: string,
  ): Promise<void>;
  savePayment(payment: PaymentEntity): Promise<void>;
  findPaymentById(id: string): Promise<PaymentEntity | null>;
  deactivatePayment(id: string, actorId?: string): Promise<void>;
  getTotalPaidAmount(invoiceId: string): Promise<number>;
  findOrderIdsByInvoiceId(invoiceId: string): Promise<string[]>;
  list(params: InvoiceListParams): Promise<{ items: InvoiceSummaryEntity[]; total: number }>;
  countUnpaid(): Promise<number>;
  /** 請求と関連する明細・入金を論理削除する。 */
  delete(id: string, actorId?: string): Promise<void>;
}

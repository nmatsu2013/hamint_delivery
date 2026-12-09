import type {
  InvoiceEntity,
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
  invoiceType?: InvoiceType;
  billingMonth?: string;
  unsent?: boolean;
  limit: number;
  offset: number;
}

export interface UninvoicedOrderLine extends SalesOrderLineEntity {
  currency: string;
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
  findUninvoicedLinesByCustomerAndPeriod(
    customerId: string,
    from: string,
    to: string,
  ): Promise<UninvoicedOrderLine[]>;
  generateInvoiceNo(date: Date): Promise<string>;
  save(invoice: InvoiceEntity, lines: InvoiceLineEntity[]): Promise<void>;
  updateStatus(id: string, status: string, actorId?: string): Promise<void>;
  updatePaymentStatus(id: string, status: PaymentStatus, changedOn: string, actorId?: string): Promise<void>;
  savePaymentStatusHistory(history: InvoicePaymentStatusHistoryEntity): Promise<void>;
  listPaymentStatusHistory(invoiceId: string): Promise<InvoicePaymentStatusHistoryEntity[]>;
  updateSending(
    id: string,
    input: UpdateInvoiceSendingInput,
    actorId?: string,
  ): Promise<void>;
  savePayment(payment: PaymentEntity): Promise<void>;
  getTotalPaidAmount(invoiceId: string): Promise<number>;
  findOrderIdsByInvoiceId(invoiceId: string): Promise<string[]>;
  list(params: InvoiceListParams): Promise<{ items: InvoiceSummaryEntity[]; total: number }>;
  countUnpaid(): Promise<number>;
  /** 確定済みの請求は物理削除できない（AT-27）。 */
  delete(id: string): Promise<void>;
}

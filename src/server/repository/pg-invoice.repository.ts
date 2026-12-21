import type {
  InvoiceEntity,
  InvoiceAmountHistoryEntity,
  InvoiceLineEntity,
  InvoicePaymentStatusHistoryEntity,
  InvoiceSummaryEntity,
  PaymentEntity,
  UpdateInvoiceSendingInput,
} from '../domain/entities/invoice.entity.js';
import {
  normalizeSalesOrderLineStatus,
} from '../domain/entities/status-mapper.js';
import {
  INVOICE_STATUS,
  PAYMENT_STATUS,
  PAYMENT_STATUS_LABEL,
  type InvoiceStatus,
  type InvoiceType,
  type PaymentStatus,
} from '../domain/entities/status.js';
import type {
  IInvoiceRepository,
  InvoiceListParams,
  UninvoicedOrderLine,
} from '../domain/repositories/invoice.repository.interface.js';
import { addDays } from '../config/date.js';
import { toNumber, type Queryable } from './database.js';
import { buildPartialUpdate } from './sql-support.js';

interface InvoiceRow {
  id: string;
  invoice_no: string;
  customer_id: string;
  customer_name?: string;
  billing_account_id?: string | null;
  billing_account_name?: string | null;
  invoice_addressee_name?: string | null;
  invoice_addressee_address?: string | null;
  invoice_addressee_email?: string | null;
  invoice_addressee_postal_code?: string | null;
  invoice_addressee_payment_terms?: string | null;
  invoice_date: string;
  due_date: string | null;
  invoice_type: string;
  billing_month: string | null;
  closing_date: string | null;
  sent_date: string | null;
  send_method: string | null;
  payment_notified_date: string | null;
  payment_alert_date: string | null;
  document_url: string | null;
  amount: string;
  currency: string;
  status: string;
  payment_status: PaymentStatus;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

const SENDING_COLUMNS = {
  amount: 'amount',
  sentDate: 'sent_date',
  sendMethod: 'send_method',
  documentUrl: 'document_url',
  paymentNotifiedDate: 'payment_notified_date',
  paymentAlertDate: 'payment_alert_date',
  dueDate: 'due_date',
} as const;

interface InvoiceLineRow {
  id: string;
  invoice_id: string;
  sales_order_line_id: string | null;
  shipment_line_id: string | null;
  amount: string;
  currency: string;
  source_amount: string;
  source_currency: string;
  exchange_rate: string;
  product_name?: string | null;
  quantity?: number | null;
  is_active: boolean;
}

interface PaymentRow {
  id: string;
  invoice_id: string;
  paid_date: string;
  paid_amount: string;
  currency: string;
  method: string | null;
  fee: string | null;
  is_active: boolean;
}

function mapInvoiceLine(row: InvoiceLineRow): InvoiceLineEntity {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    salesOrderLineId: row.sales_order_line_id,
    shipmentLineId: row.shipment_line_id,
    amount: toNumber(row.amount),
    currency: row.currency,
    sourceAmount: toNumber(row.source_amount),
    sourceCurrency: row.source_currency,
    exchangeRate: toNumber(row.exchange_rate),
    productName: row.product_name ?? undefined,
    quantity: row.quantity ?? undefined,
    isActive: row.is_active,
  };
}

function mapPayment(row: PaymentRow): PaymentEntity {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    paidDate: row.paid_date,
    paidAmount: toNumber(row.paid_amount),
    currency: row.currency,
    method: row.method,
    fee: row.fee === null ? null : toNumber(row.fee),
    isActive: row.is_active,
  };
}

export class PgInvoiceRepository implements IInvoiceRepository {
  constructor(private readonly db: Queryable) {}

  async findById(id: string): Promise<InvoiceEntity | null> {
    const result = await this.db.query<InvoiceRow>(
      `select inv.*, c.clinic_name as customer_name, ba.billing_name as billing_account_name
       from invoices inv
       join customers c on c.id = inv.customer_id
       left join billing_accounts ba on ba.id = inv.billing_account_id
       where inv.id = $1 and inv.is_active`,
      [id],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return this.hydrate(row);
  }

  async findByInvoiceNo(invoiceNo: string): Promise<InvoiceEntity | null> {
    const result = await this.db.query<{ id: string }>(
      `select id from invoices where invoice_no = $1 and is_active`,
      [invoiceNo],
    );
    const id = result.rows[0]?.id;
    return id ? this.findById(id) : null;
  }

  async findBySalesOrderId(salesOrderId: string): Promise<InvoiceEntity[]> {
    const result = await this.db.query<{ invoice_id: string }>(
      `select distinct il.invoice_id
       from invoice_lines il
       join sales_order_lines sol on sol.id = il.sales_order_line_id
       join invoices inv on inv.id = il.invoice_id
       where sol.sales_order_id = $1 and il.is_active and inv.is_active`,
      [salesOrderId],
    );
    const invoices: InvoiceEntity[] = [];
    for (const row of result.rows) {
      const invoice = await this.findById(row.invoice_id);
      if (invoice) {
        invoices.push(invoice);
      }
    }
    return invoices;
  }

  async findUnpaidByCustomerAndAmount(customerId:string,amount:number):Promise<InvoiceEntity[]>{
    const result=await this.db.query<{id:string}>(`select id from invoices where customer_id=$1 and amount=$2 and payment_status<>'paid' and is_active`,[customerId,amount]);
    const items:InvoiceEntity[]=[];for(const r of result.rows){const invoice=await this.findById(r.id);if(invoice)items.push(invoice);}return items;
  }

  private async hydrate(row: InvoiceRow): Promise<InvoiceEntity> {
    const lineResult = await this.db.query<InvoiceLineRow>(
      `select il.*, p.product_name, sol.quantity
       from invoice_lines il
       left join sales_order_lines sol on sol.id = il.sales_order_line_id
       left join products p on p.id = sol.product_id
       where il.invoice_id = $1 and il.is_active
       order by il.created_at, il.id`,
      [row.id],
    );
    const paymentResult = await this.db.query<PaymentRow>(
      `select * from payments where invoice_id = $1 and is_active
       order by paid_date asc, created_at asc`,
      [row.id],
    );
    const paidAmount = paymentResult.rows.reduce(
      (total, payment) => total + toNumber(payment.paid_amount),
      0,
    );
    const amount = toNumber(row.amount);
    const isFullyPaid = amount > 0 && paidAmount >= amount;
    const effectiveStatus = isFullyPaid
      ? INVOICE_STATUS.PAID
      : paidAmount > 0
        ? INVOICE_STATUS.PARTIALLY_PAID
        : row.status === INVOICE_STATUS.UNBILLED
          ? INVOICE_STATUS.UNBILLED
          : INVOICE_STATUS.ISSUED;
    const effectivePaymentStatus = isFullyPaid
      ? PAYMENT_STATUS.PAID
      : row.payment_status === PAYMENT_STATUS.PAID
        ? PAYMENT_STATUS.UNPAID
        : row.payment_status;
    const salesOrderIds = await this.findOrderIdsByInvoiceId(row.id);
    const invoiceType = (row.invoice_type === 'monthly' ? 'monthly' : 'per_order') as InvoiceType;
    return {
      id: row.id,
      invoiceNo: row.invoice_no,
      customerId: row.customer_id,
      customerName: row.invoice_addressee_name ?? row.billing_account_name ?? row.customer_name,
      billingAccountId: row.billing_account_id ?? null,
      billingAccountName: row.billing_account_name ?? null,
      invoiceAddresseeName: row.invoice_addressee_name ?? null,
      invoiceAddresseeAddress: row.invoice_addressee_address ?? null,
      invoiceAddresseeEmail: row.invoice_addressee_email ?? null,
      invoiceAddresseePostalCode: row.invoice_addressee_postal_code ?? null,
      invoiceAddresseePaymentTerms: row.invoice_addressee_payment_terms ?? null,
      invoiceDate: row.invoice_date,
      dueDate: row.due_date,
      invoiceType,
      billingMonth: row.billing_month,
      closingDate: row.closing_date,
      sentDate: row.sent_date,
      sendMethod: row.send_method,
      paymentNotifiedDate: row.payment_notified_date,
      documentUrl: row.document_url,
      paymentAlertDate: row.payment_alert_date ?? (row.sent_date ? addDays(row.sent_date, 7) : null),
      amount,
      currency: row.currency,
      status: effectiveStatus,
      paymentStatus: effectivePaymentStatus,
      paymentStatusLabel: PAYMENT_STATUS_LABEL[effectivePaymentStatus],
      isActive: row.is_active,
      lines: lineResult.rows.map(mapInvoiceLine),
      payments: paymentResult.rows.map(mapPayment),
      paidAmount,
      unpaidAmount: Math.max(amount - paidAmount, 0),
      salesOrderIds,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async findMonthlyByCustomerAndMonth(
    customerId: string,
    billingMonthFirstDay: string,
  ): Promise<InvoiceEntity | null> {
    const result = await this.db.query<{ id: string }>(
      `select id from invoices
       where customer_id = $1
         and invoice_type = 'monthly'
         and billing_month = $2
         and is_active`,
      [customerId, billingMonthFirstDay],
    );
    const id = result.rows[0]?.id;
    return id ? this.findById(id) : null;
  }

  async findMonthlyByBillingAccountAndMonth(
    billingAccountId: string,
    billingMonthFirstDay: string,
  ): Promise<InvoiceEntity | null> {
    const result = await this.db.query<{ id: string }>(
      `select id from invoices
       where billing_account_id = $1
         and invoice_type = 'monthly'
         and billing_month = $2
         and is_active`,
      [billingAccountId, billingMonthFirstDay],
    );
    const id = result.rows[0]?.id;
    return id ? this.findById(id) : null;
  }

  async findUninvoicedLinesByBillingAccountAndPeriod(
    billingAccountId: string,
    from: string,
    to: string,
  ): Promise<UninvoicedOrderLine[]> {
    const result = await this.db.query<{
      id: string;
      sales_order_id: string;
      product_id: string;
      product_code: string;
      product_name: string;
      model_no: string | null;
      spec_note: string | null;
      supplier_id: string | null;
      quantity: number;
      unit_price: string;
      order_unit: string | null;
      piece_qty: number | null;
      order_line_type: 'product' | 'shipping' | 'discount' | null;
      product_note: string | null;
      stock_check_status: string | null;
      line_status: string;
      note: string | null;
      is_active: boolean;
      currency: string;
      customer_id: string;
    }>(
      `select sol.*, p.product_code, p.product_name, p.model_no, p.spec_note, p.supplier_id,
              coalesce(sol.currency, so.currency) as currency, so.customer_id
       from sales_order_lines sol
       join sales_orders so on so.id = sol.sales_order_id
       join products p on p.id = sol.product_id
       where so.is_active
         and sol.is_active
         and so.status <> '取消'
         and sol.line_status <> '取消'
         and so.order_date >= $2
         and so.order_date <= $3
         and exists (
           select 1 from customer_billing_assignments a
           where a.customer_id = so.customer_id
             and a.billing_account_id = $1
             and a.is_active
             and a.valid_from <= $3::date
             and (a.valid_to is null or a.valid_to >= $3::date)
         )
         and not exists (
           select 1 from invoice_lines il
           join invoices inv on inv.id = il.invoice_id
           where il.sales_order_line_id = sol.id
             and il.is_active
             and inv.is_active
         )
       order by so.order_date asc, so.created_at asc, sol.id asc`,
      [billingAccountId, from, to],
    );
    return result.rows.map((row) => ({
      id: row.id,
      salesOrderId: row.sales_order_id,
      productId: row.product_id,
      productCode: row.product_code,
      productName: row.product_name,
      modelNo: row.model_no ?? undefined,
      specNote: row.spec_note,
      supplierId: row.supplier_id ?? undefined,
      quantity: row.quantity,
      unitPrice: toNumber(row.unit_price),
      orderUnit: row.order_unit,
      pieceQty: row.piece_qty,
      orderLineType: row.order_line_type ?? 'product',
      productNote: row.product_note,
      stockCheckStatus: row.stock_check_status,
      lineStatus: normalizeSalesOrderLineStatus(row.line_status),
      shippedQuantity: 0,
      note: row.note,
      isActive: row.is_active,
      currency: row.currency,
      customerId: row.customer_id,
    }));
  }

  async findUninvoicedLinesByCustomerAndPeriod(
    customerId: string,
    from: string,
    to: string,
  ): Promise<UninvoicedOrderLine[]> {
    const result = await this.db.query<{
      id: string;
      sales_order_id: string;
      product_id: string;
      product_code: string;
      product_name: string;
      model_no: string | null;
      spec_note: string | null;
      supplier_id: string | null;
      quantity: number;
      unit_price: string;
      order_unit: string | null;
      piece_qty: number | null;
      order_line_type: 'product' | 'shipping' | 'discount' | null;
      product_note: string | null;
      stock_check_status: string | null;
      line_status: string;
      note: string | null;
      is_active: boolean;
      currency: string;
      customer_id: string;
    }>(
      `select sol.*, p.product_code, p.product_name, p.model_no, p.spec_note, p.supplier_id,
              coalesce(sol.currency, so.currency) as currency, so.customer_id
       from sales_order_lines sol
       join sales_orders so on so.id = sol.sales_order_id
       join products p on p.id = sol.product_id
       where so.customer_id = $1
         and so.is_active
         and sol.is_active
         and so.status <> '取消'
         and sol.line_status <> '取消'
         and so.order_date >= $2
         and so.order_date <= $3
         and not exists (
           select 1 from invoice_lines il
           join invoices inv on inv.id = il.invoice_id
           where il.sales_order_line_id = sol.id
             and il.is_active
             and inv.is_active
         )
       order by so.order_date asc, so.created_at asc, sol.id asc`,
      [customerId, from, to],
    );
    return result.rows.map((row) => ({
      id: row.id,
      salesOrderId: row.sales_order_id,
      productId: row.product_id,
      productCode: row.product_code,
      productName: row.product_name,
      modelNo: row.model_no ?? undefined,
      specNote: row.spec_note,
      supplierId: row.supplier_id ?? undefined,
      quantity: row.quantity,
      unitPrice: toNumber(row.unit_price),
      orderUnit: row.order_unit,
      pieceQty: row.piece_qty,
      orderLineType: row.order_line_type ?? 'product',
      productNote: row.product_note,
      stockCheckStatus: row.stock_check_status,
      lineStatus: normalizeSalesOrderLineStatus(row.line_status),
      shippedQuantity: 0,
      note: row.note,
      isActive: row.is_active,
      currency: row.currency,
      customerId: row.customer_id,
    }));
  }

  async generateInvoiceNo(date: Date): Promise<string> {
    const ymd = date.toISOString().slice(2, 10).replace(/-/g, '');
    const prefix = `inv${ymd}-`;
    await this.db.query(`select pg_advisory_xact_lock(hashtext($1))`, [prefix]);
    const result = await this.db.query<{ next: string }>(
      `select coalesce(max(substring(invoice_no from '[0-9]+$')::int), 0) + 1 as next
       from invoices where invoice_no like $1`,
      [`${prefix}%`],
    );
    return `${prefix}${String(toNumber(result.rows[0]?.next, 1)).padStart(2, '0')}`;
  }

  async save(invoice: InvoiceEntity, lines: InvoiceLineEntity[]): Promise<void> {
    await this.db.query(
      `insert into invoices
        (id, invoice_no, customer_id, billing_account_id, invoice_addressee_name,
         invoice_addressee_address, invoice_addressee_email, invoice_addressee_postal_code,
         invoice_addressee_payment_terms,
         invoice_date, due_date, invoice_type, billing_month, closing_date,
         sent_date, send_method, payment_notified_date, document_url, amount, currency, status, payment_status, is_active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,true)`,
      [
        invoice.id,
        invoice.invoiceNo,
        invoice.customerId,
        invoice.billingAccountId ?? null,
        invoice.invoiceAddresseeName ?? null,
        invoice.invoiceAddresseeAddress ?? null,
        invoice.invoiceAddresseeEmail ?? null,
        invoice.invoiceAddresseePostalCode ?? null,
        invoice.invoiceAddresseePaymentTerms ?? null,
        invoice.invoiceDate,
        invoice.dueDate,
        invoice.invoiceType,
        invoice.billingMonth,
        invoice.closingDate,
        invoice.sentDate,
        invoice.sendMethod,
        invoice.paymentNotifiedDate,
        invoice.documentUrl,
        invoice.amount,
        invoice.currency,
        invoice.status,
        invoice.paymentStatus,
      ],
    );
    for (const line of lines) {
      await this.db.query(
        `insert into invoice_lines
          (id, invoice_id, sales_order_line_id, shipment_line_id, amount, currency,
           source_amount, source_currency, exchange_rate, annual_discount_rank,
           annual_discount_per_piece, annual_discount_amount, is_active)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true)`,
        [
          line.id,
          invoice.id,
          line.salesOrderLineId,
          line.shipmentLineId,
          line.amount,
          line.currency,
          line.sourceAmount ?? line.amount,
          line.sourceCurrency ?? line.currency,
          line.exchangeRate ?? 1,
          line.annualDiscountRank ?? null,
          line.annualDiscountPerPiece ?? null,
          line.annualDiscountAmount ?? null,
        ],
      );
    }
  }

  async updateStatus(id: string, status: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update invoices set status = $2, updated_by = $3 where id = $1`,
      [id, status, actorId ?? null],
    );
  }

  async updatePaymentStatus(id: string, status: PaymentStatus, changedOn: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update invoices set payment_status = $2,
         payment_notified_date = case
           when payment_notified_date is null
             and $2 in ('notified', 'hold_info_required', 'hold_normal', 'paid')
           then $3
           else payment_notified_date
         end,
         updated_by = $4 where id = $1`,
      [id, status, changedOn, actorId ?? null],
    );
  }

  async savePaymentStatusHistory(history: InvoicePaymentStatusHistoryEntity): Promise<void> {
    await this.db.query(
      `insert into invoice_payment_status_history
       (id, invoice_id, from_status, to_status, changed_on, is_correction, note, payment_import_row_id, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [history.id, history.invoiceId, history.fromStatus, history.toStatus, history.changedOn,
       history.isCorrection, history.note, history.paymentImportRowId, history.createdBy],
    );
  }

  async listPaymentStatusHistory(invoiceId: string): Promise<InvoicePaymentStatusHistoryEntity[]> {
    const result = await this.db.query<{
      id:string; invoice_id:string; from_status:PaymentStatus; to_status:PaymentStatus; changed_on:string;
      is_correction:boolean; note:string|null; payment_import_row_id:string|null; created_at:string; created_by:string|null;
    }>(`select * from invoice_payment_status_history where invoice_id = $1 order by created_at asc, id asc`, [invoiceId]);
    return result.rows.map((row) => ({ id:row.id, invoiceId:row.invoice_id, fromStatus:row.from_status,
      toStatus:row.to_status, changedOn:row.changed_on, isCorrection:row.is_correction, note:row.note,
      paymentImportRowId:row.payment_import_row_id, createdAt:row.created_at, createdBy:row.created_by }));
  }

  async saveAmountHistory(history: InvoiceAmountHistoryEntity): Promise<void> {
    await this.db.query(
      `insert into invoice_amount_history
        (id, invoice_id, previous_amount, new_amount, currency, note, changed_at, changed_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [history.id, history.invoiceId, history.previousAmount, history.newAmount, history.currency,
       history.note, history.changedAt, history.changedBy],
    );
  }

  async listAmountHistory(invoiceId: string): Promise<InvoiceAmountHistoryEntity[]> {
    const result = await this.db.query<{
      id:string; invoice_id:string; previous_amount:string; new_amount:string; currency:string;
      note:string|null; changed_at:string; changed_by_name:string|null;
    }>(
      `select h.id, h.invoice_id, h.previous_amount, h.new_amount, h.currency, h.note, h.changed_at,
              coalesce(u.display_name, u.login_id, h.changed_by::text) as changed_by_name
       from invoice_amount_history h
       left join app_users u on u.id = h.changed_by
       where h.invoice_id = $1 order by h.changed_at desc, h.id desc`,
      [invoiceId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      invoiceId: row.invoice_id,
      previousAmount: toNumber(row.previous_amount),
      newAmount: toNumber(row.new_amount),
      currency: row.currency,
      note: row.note,
      changedAt: row.changed_at,
      changedBy: row.changed_by_name,
    }));
  }

  async updateSending(
    id: string,
    input: UpdateInvoiceSendingInput,
    actorId?: string,
  ): Promise<void> {
    const { sets, values } = buildPartialUpdate(input, SENDING_COLUMNS, 2);
    if (sets.length === 0) {
      return;
    }
    const actorIndex = values.length + 2;
    await this.db.query(
      `update invoices set ${sets.join(', ')}, updated_by = $${actorIndex} where id = $1`,
      [id, ...values, actorId ?? null],
    );
  }

  async savePayment(payment: PaymentEntity): Promise<void> {
    await this.db.query(
      `insert into payments
        (id, invoice_id, paid_date, paid_amount, currency, method, fee, is_active, created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,true,$8,$8)`,
      [
        payment.id,
        payment.invoiceId,
        payment.paidDate,
        payment.paidAmount,
        payment.currency,
        payment.method,
        payment.fee,
        null,
      ],
    );
  }

  async findPaymentById(id: string): Promise<PaymentEntity | null> {
    const result = await this.db.query<PaymentRow>(
      `select * from payments where id = $1 and is_active`,
      [id],
    );
    return result.rows[0] ? mapPayment(result.rows[0]) : null;
  }

  async deactivatePayment(id: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update payments set is_active = false, updated_by = $2 where id = $1 and is_active`,
      [id, actorId ?? null],
    );
  }

  async getTotalPaidAmount(invoiceId: string): Promise<number> {
    const result = await this.db.query<{ total: string }>(
      `select coalesce(sum(paid_amount), 0) as total
       from payments where invoice_id = $1 and is_active`,
      [invoiceId],
    );
    return toNumber(result.rows[0]?.total);
  }

  async findOrderIdsByInvoiceId(invoiceId: string): Promise<string[]> {
    const result = await this.db.query<{ sales_order_id: string }>(
      `select distinct sol.sales_order_id
       from invoice_lines il
       join sales_order_lines sol on sol.id = il.sales_order_line_id
       where il.invoice_id = $1 and il.is_active`,
      [invoiceId],
    );
    return result.rows.map((row) => row.sales_order_id);
  }

  async list(
    params: InvoiceListParams,
  ): Promise<{ items: InvoiceSummaryEntity[]; total: number }> {
    const values: unknown[] = [];
    const conditions: string[] = ['inv.is_active'];
    if (params.status) {
      values.push(params.status);
      conditions.push(`inv.status = $${values.length}`);
    }
    if (params.customerId) {
      values.push(params.customerId);
      conditions.push(`inv.customer_id = $${values.length}`);
    }
    if (params.billingAccountId) {
      values.push(params.billingAccountId);
      conditions.push(`inv.billing_account_id = $${values.length}`);
    }
    if (params.orderDateFrom) {
      values.push(params.orderDateFrom);
      conditions.push(`exists (
        select 1 from invoice_lines filter_il
        join sales_order_lines filter_sol on filter_sol.id = filter_il.sales_order_line_id and filter_sol.is_active
        join sales_orders filter_so on filter_so.id = filter_sol.sales_order_id and filter_so.is_active
        where filter_il.invoice_id = inv.id and filter_il.is_active
          and filter_so.order_date >= $${values.length}
      )`);
    }
    if (params.orderDateTo) {
      values.push(params.orderDateTo);
      conditions.push(`exists (
        select 1 from invoice_lines filter_il
        join sales_order_lines filter_sol on filter_sol.id = filter_il.sales_order_line_id and filter_sol.is_active
        join sales_orders filter_so on filter_so.id = filter_sol.sales_order_id and filter_so.is_active
        where filter_il.invoice_id = inv.id and filter_il.is_active
          and filter_so.order_date <= $${values.length}
      )`);
    }
    if (params.invoiceType) {
      values.push(params.invoiceType);
      conditions.push(`inv.invoice_type = $${values.length}`);
    }
    if (params.billingMonth) {
      values.push(`${params.billingMonth}-01`);
      conditions.push(`inv.billing_month = $${values.length}`);
    }
    if (params.unsent === true) {
      conditions.push('inv.sent_date is null');
    } else if (params.unsent === false) {
      conditions.push('inv.sent_date is not null');
    }
    values.push(params.limit, params.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;

    const result = await this.db.query<
      InvoiceRow & {
        paid_amount: string | null;
        order_nos: string[] | null;
        total_count: string;
      }
    >(
      `select inv.*, c.clinic_name as customer_name, ba.billing_name as billing_account_name,
              coalesce(pay.paid_amount, 0) as paid_amount,
              ord.order_nos,
              count(*) over() as total_count
       from invoices inv
       join customers c on c.id = inv.customer_id
       left join billing_accounts ba on ba.id = inv.billing_account_id
       left join lateral (
         select sum(p.paid_amount) as paid_amount
         from payments p where p.invoice_id = inv.id and p.is_active
       ) pay on true
       left join lateral (
         select array_agg(distinct so.order_no) as order_nos
         from invoice_lines il
         join sales_order_lines sol on sol.id = il.sales_order_line_id
         join sales_orders so on so.id = sol.sales_order_id
         where il.invoice_id = inv.id and il.is_active
       ) ord on true
       where ${conditions.join(' and ')}
       order by inv.invoice_date desc, inv.invoice_no desc
       limit $${limitIndex} offset $${offsetIndex}`,
      values,
    );

    const items = result.rows.map((row) => {
      const amount = toNumber(row.amount);
      const paidAmount = toNumber(row.paid_amount);
      const isFullyPaid = amount > 0 && paidAmount >= amount;
      const status = isFullyPaid
        ? INVOICE_STATUS.PAID
        : paidAmount > 0
          ? INVOICE_STATUS.PARTIALLY_PAID
          : row.status === INVOICE_STATUS.UNBILLED
            ? INVOICE_STATUS.UNBILLED
            : INVOICE_STATUS.ISSUED;
      const paymentStatus = isFullyPaid
        ? PAYMENT_STATUS.PAID
        : row.payment_status === PAYMENT_STATUS.PAID
          ? PAYMENT_STATUS.UNPAID
          : row.payment_status;
      const invoiceType = (row.invoice_type === 'monthly' ? 'monthly' : 'per_order') as InvoiceType;
      return {
        id: row.id,
        invoiceNo: row.invoice_no,
        customerName: row.invoice_addressee_name ?? row.billing_account_name ?? row.customer_name ?? '',
        billingAccountId: row.billing_account_id ?? null,
        billingAccountName: row.billing_account_name ?? null,
        invoiceDate: row.invoice_date,
        dueDate: row.due_date,
        invoiceType,
        billingMonth: row.billing_month,
        sentDate: row.sent_date,
        sendMethod: row.send_method,
        paymentNotifiedDate: row.payment_notified_date,
        paymentAlertDate: row.payment_alert_date ?? (row.sent_date ? addDays(row.sent_date, 7) : null),
        documentUrl: row.document_url,
        amount,
        currency: row.currency,
        status: status as InvoiceStatus,
        paymentStatus,
        paymentStatusLabel: PAYMENT_STATUS_LABEL[paymentStatus],
        paidAmount,
        unpaidAmount: Math.max(amount - paidAmount, 0),
        orderNos: row.order_nos ?? [],
      };
    });
    return { items, total: toNumber(result.rows[0]?.total_count) };
  }

  async countUnpaid(): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      `select count(*) as count from invoices
       where is_active and status in ('請求済', '一部入金')`,
    );
    return toNumber(result.rows[0]?.count);
  }

  async delete(id: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update payments
       set is_active = false, updated_by = $2
       where invoice_id = $1 and is_active`,
      [id, actorId ?? null],
    );
    await this.db.query(
      `update invoice_lines
       set is_active = false, updated_by = $2
       where invoice_id = $1 and is_active`,
      [id, actorId ?? null],
    );
    await this.db.query(
      `update invoices
       set is_active = false, updated_by = $2
       where id = $1 and is_active`,
      [id, actorId ?? null],
    );
  }
}

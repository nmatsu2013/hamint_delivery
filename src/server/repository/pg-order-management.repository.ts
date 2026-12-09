import type { OrderManagementRowEntity } from '../domain/entities/order-management.entity.js';
import type {
  IOrderManagementRepository,
  OrderManagementListParams,
} from '../domain/repositories/order-management.repository.interface.js';
import { toNullableNumber, toNumber, type Queryable } from './database.js';

interface OrderManagementRow {
  sales_order_line_id: string;
  sales_order_id: string;
  invoice_no: string | null;
  invoice_url: string | null;
  customer_symbol: string | null;
  clinic_name: string;
  sales_rep: string | null;
  product_name: string;
  quantity: number;
  order_unit: string | null;
  piece_qty: number | null;
  billing_note: string | null;
  product_note: string | null;
  stock_check_status: string | null;
  order_date: string;
  order_channel: string | null;
  invoice_sent_date: string | null;
  invoice_send_method: string | null;
  payment_alert_date: string | null;
  due_date: string | null;
  transfer_name: string | null;
  invoice_amount: string | null;
  payment_notified_date: string | null;
  paid_date: string | null;
  po_ordered_date: string | null;
  po_no: string | null;
  deal_type: string | null;
  box_status: string | null;
  packing_list_status: string | null;
  carrier_booked_date: string | null;
  carrier: string | null;
  scheduled_ship_date: string | null;
  shipped_date: string | null;
  scheduled_delivery_date: string | null;
  import_docs_sent_date: string | null;
  mhlw_application_no: string | null;
  import_docs_returned_date: string | null;
  carrier_submitted_date: string | null;
  bl_awb_no: string | null;
  delivered_date: string | null;
  shipping_note: string | null;
  region: string | null;
  paid_plus_21_date: string | null;
  order_plus_21_date: string | null;
  product_code: string;
  payoneer_submitted_date: string | null;
  status_notes: string | null;
}

function mapRow(row: OrderManagementRow): OrderManagementRowEntity {
  return {
    salesOrderLineId: row.sales_order_line_id,
    salesOrderId: row.sales_order_id,
    invoiceNo: row.invoice_no,
    invoiceUrl: row.invoice_url,
    customerSymbol: row.customer_symbol,
    clinicName: row.clinic_name,
    salesRep: row.sales_rep,
    productName: row.product_name,
    quantity: row.quantity,
    orderUnit: row.order_unit,
    pieceQty: row.piece_qty,
    billingNote: row.billing_note,
    productNote: row.product_note,
    stockCheckStatus: row.stock_check_status,
    orderDate: row.order_date,
    orderChannel: row.order_channel,
    invoiceSentDate: row.invoice_sent_date,
    invoiceSendMethod: row.invoice_send_method,
    paymentAlertDate: row.payment_alert_date,
    dueDate: row.due_date,
    transferName: row.transfer_name,
    invoiceAmount: toNullableNumber(row.invoice_amount),
    paymentNotifiedDate: row.payment_notified_date,
    paidDate: row.paid_date,
    poOrderedDate: row.po_ordered_date,
    poNo: row.po_no,
    dealType: row.deal_type,
    boxStatus: row.box_status,
    packingListStatus: row.packing_list_status,
    carrierBookedDate: row.carrier_booked_date,
    carrier: row.carrier,
    scheduledShipDate: row.scheduled_ship_date,
    shippedDate: row.shipped_date,
    scheduledDeliveryDate: row.scheduled_delivery_date,
    importDocsSentDate: row.import_docs_sent_date,
    mhlwApplicationNo: row.mhlw_application_no,
    importDocsReturnedDate: row.import_docs_returned_date,
    carrierSubmittedDate: row.carrier_submitted_date,
    blAwbNo: row.bl_awb_no,
    deliveredDate: row.delivered_date,
    shippingNote: row.shipping_note,
    region: row.region,
    paidPlus21Date: row.paid_plus_21_date,
    orderPlus21Date: row.order_plus_21_date,
    productCode: row.product_code,
    payoneerSubmittedDate: row.payoneer_submitted_date,
    statusNotes: row.status_notes,
  };
}

export class PgOrderManagementRepository implements IOrderManagementRepository {
  constructor(private readonly db: Queryable) {}

  async list(
    params: OrderManagementListParams,
  ): Promise<{ items: OrderManagementRowEntity[]; total: number }> {
    const values: unknown[] = [];
    const conditions: string[] = [];

    if (params.search) {
      values.push(`%${params.search}%`);
      const idx = values.length;
      conditions.push(
        `(clinic_name ilike $${idx}
          or coalesce(invoice_no, '') ilike $${idx}
          or coalesce(po_no, '') ilike $${idx}
          or product_name ilike $${idx}
          or coalesce(bl_awb_no, '') ilike $${idx}
          or coalesce(customer_symbol, '') ilike $${idx})`,
      );
    }
    if (params.salesRep) {
      values.push(params.salesRep);
      conditions.push(`sales_rep = $${values.length}`);
    }
    if (params.orderDateFrom) {
      values.push(params.orderDateFrom);
      conditions.push(`order_date >= $${values.length}`);
    }
    if (params.orderDateTo) {
      values.push(params.orderDateTo);
      conditions.push(`order_date <= $${values.length}`);
    }
    if (params.alert === 'unpaid_overdue') {
      values.push(params.today);
      conditions.push(`paid_date is null and payment_alert_date <= $${values.length}`);
    } else if (params.alert === 'undelivered') {
      conditions.push(`delivered_date is null and shipped_date is not null`);
    } else if (params.alert === 'no_invoice_sent') {
      conditions.push(`invoice_sent_date is null`);
    }

    const whereClause = conditions.length > 0 ? `where ${conditions.join(' and ')}` : '';
    values.push(params.limit, params.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;

    const result = await this.db.query<OrderManagementRow & { total_count: string }>(
      `select *, count(*) over() as total_count
       from v_order_management
       ${whereClause}
       order by order_date desc, invoice_no desc nulls last
       limit $${limitIndex} offset $${offsetIndex}`,
      values,
    );

    return {
      items: result.rows.map(mapRow),
      total: toNumber(result.rows[0]?.total_count),
    };
  }
}

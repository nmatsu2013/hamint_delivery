import type {
  SalesOrderEntity,
  SalesOrderLineEntity,
  SalesOrderSummaryEntity,
  PaymentStatusLabel,
  UpdateSalesOrderManagementInput,
  UpdateSalesOrderManagementLineInput,
} from '../domain/entities/sales-order.entity.js';
import type {
  SalesOrderIdempotencyInput,
  SalesOrderIdempotencyRecord,
  SalesOrderListParams,
  ISalesOrderRepository,
} from '../domain/repositories/sales-order.repository.interface.js';
import {
  normalizeSalesOrderLineStatus,
  normalizeSalesOrderStatus,
} from '../domain/entities/status-mapper.js';
import type { SalesOrderStatus } from '../domain/entities/status.js';
import {
  toNullableNumber,
  toNumber,
  toStringValue,
  type Queryable,
} from './database.js';
import { buildPartialUpdate } from './sql-support.js';

/** 部分更新で使う入力キー → 列名の対応表（キー名を SQL に直接埋め込まない）。 */
const ORDER_MANAGEMENT_COLUMNS: Readonly<
  Record<Exclude<keyof UpdateSalesOrderManagementInput, 'lines'>, string>
> = {
  salesRep: 'sales_rep',
  orderChannel: 'order_channel',
  dealType: 'deal_type',
  billingNote: 'billing_note',
};

const LINE_MANAGEMENT_COLUMNS: Readonly<
  Record<Exclude<keyof UpdateSalesOrderManagementLineInput, 'id'>, string>
> = {
  orderUnit: 'order_unit',
  pieceQty: 'piece_qty',
  productNote: 'product_note',
  stockCheckStatus: 'stock_check_status',
};

const PAYMENT_LATERAL = `
  left join lateral (
    select count(distinct inv.id) as invoice_count,
           count(distinct inv.id) filter (where inv.status <> '未請求') as billed_count,
           count(distinct inv.id) filter (
             where inv.payment_status in ('hold_info_required', 'hold_normal')
           ) as hold_count,
           count(distinct inv.id) filter (
             where inv.payment_status = 'paid' or inv.status = '入金済'
           ) as paid_count
    from sales_order_lines sol2
    join invoice_lines il on il.sales_order_line_id = sol2.id and il.is_active
    join invoices inv on inv.id = il.invoice_id and inv.is_active
    where sol2.sales_order_id = so.id and sol2.is_active
  ) pay on true
`;

function paymentStatusSql(): string {
  return `case
    when pay.invoice_count is null or pay.invoice_count = 0 then '未請求'
    when pay.billed_count = 0 then '未請求'
    when pay.paid_count = pay.invoice_count then '入金済み'
    when pay.hold_count > 0 then '入金保留'
    else '請求済み'
  end`;
}

function mapPaymentStatus(value: unknown): PaymentStatusLabel {
  if (value === '入金済み') return '入金済み';
  if (value === '入金保留') return '入金保留';
  if (value === '請求済み') return '請求済み';
  return '未請求';
}

interface OrderRow {
  id: string;
  order_no: string;
  reception_no: string | number | null;
  order_date: string;
  customer_id: string;
  clinic_name: string;
  ship_to_id: string;
  ship_to_name: string;
  requested_date: string | null;
  status: string;
  total_amount: string;
  currency: string;
  note: string | null;
  sales_rep: string | null;
  order_channel: string | null;
  deal_type: string | null;
  billing_note: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  payment_status?: string;
}

export interface LineRow {
  id: string;
  sales_order_id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  model_no: string;
  spec_note: string | null;
  supplier_id: string;
  quantity: number;
  unit_price: string;
  supplier_unit_cost?: string | null;
  supplier_currency?: string | null;
  list_unit_price?: string | null;
  discount_rate?: string | null;
  price_source?: 'customer_price'|'discount_rate'|'product_new_price'|'standard'|'manual'|'adjustment'|null;
  order_line_type?: 'product' | 'shipping' | 'discount';
  currency: string;
  line_status: string;
  shipped_quantity: string | null;
  order_unit: string | null;
  piece_qty: number | string | null;
  product_note: string | null;
  stock_check_status: string | null;
  is_active: boolean;
}

function mapLine(row: LineRow): SalesOrderLineEntity {
  return {
    id: row.id,
    salesOrderId: row.sales_order_id,
    productId: row.product_id,
    productCode: row.product_code,
    productName: row.product_name,
    modelNo: row.model_no,
    specNote: row.spec_note,
    supplierId: row.supplier_id,
    quantity: row.quantity,
    unitPrice: toNumber(row.unit_price),
    supplierUnitCost: row.supplier_unit_cost == null ? null : toNumber(row.supplier_unit_cost),
    supplierCurrency: row.supplier_currency ?? null,
    listUnitPrice: row.list_unit_price == null ? null : toNumber(row.list_unit_price),
    discountRate: row.discount_rate == null ? null : toNumber(row.discount_rate),
    priceSource: row.price_source ?? null,
    orderLineType: row.order_line_type ?? 'product',
    currency: row.currency,
    lineStatus: normalizeSalesOrderLineStatus(row.line_status),
    shippedQuantity: toNumber(row.shipped_quantity),
    orderUnit: row.order_unit ?? null,
    pieceQty: toNullableNumber(row.piece_qty),
    productNote: row.product_note ?? null,
    stockCheckStatus: row.stock_check_status ?? null,
    isActive: row.is_active,
  };
}

const LINE_SELECT = `
  select sol.*, p.product_code, p.product_name, p.model_no, p.spec_note, p.supplier_id,
         supplier_price.unit_cost as supplier_unit_cost,
         supplier_price.currency as supplier_currency,
         coalesce(sl.shipped_quantity, 0) as shipped_quantity
  from sales_order_lines sol
  join products p on p.id = sol.product_id
  left join lateral (
    select sp.unit_cost, sp.currency
    from supplier_prices sp
    where sp.product_id = sol.product_id and sp.is_active
      and sp.valid_from <= current_date and sp.valid_to >= current_date
    order by sp.valid_from desc limit 1
  ) supplier_price on true
  left join (
    select sales_order_line_id, sum(quantity) as shipped_quantity
    from shipment_lines where is_active group by sales_order_line_id
  ) sl on sl.sales_order_line_id = sol.id
`;

export class PgSalesOrderRepository implements ISalesOrderRepository {
  constructor(private readonly db: Queryable) {}

  async findById(id: string): Promise<SalesOrderEntity | null> {
    const orderResult = await this.db.query<OrderRow>(
      `select so.*, c.clinic_name, ca.ship_to_name, ${paymentStatusSql()} as payment_status
       from sales_orders so
       join customers c on c.id = so.customer_id
       join customer_addresses ca on ca.id = so.ship_to_id
       ${PAYMENT_LATERAL}
       where so.id = $1 and so.is_active`,
      [id],
    );
    const row = orderResult.rows[0];
    if (!row) {
      return null;
    }
    const lines = await this.findLinesByOrderId(row.id);
    return {
      id: row.id,
      orderNo: row.order_no,
      receptionNo: row.reception_no == null ? undefined : toNumber(row.reception_no),
      orderDate: row.order_date,
      customerId: row.customer_id,
      customerName: row.clinic_name,
      shipToId: row.ship_to_id,
      shipToName: row.ship_to_name,
      requestedDate: row.requested_date,
      status: normalizeSalesOrderStatus(row.status),
      totalAmount: toNumber(row.total_amount),
      currency: row.currency,
      note: row.note,
      salesRep: row.sales_rep ?? null,
      orderChannel: row.order_channel ?? null,
      dealType: row.deal_type ?? null,
      billingNote: row.billing_note ?? null,
      isActive: row.is_active,
      lines,
      paymentStatus: mapPaymentStatus(row.payment_status),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async findByOrderNo(orderNo: string): Promise<SalesOrderEntity | null> {
    const result = await this.db.query<{ id: string }>(
      `select id from sales_orders where order_no = $1 and is_active`,
      [orderNo],
    );
    const id = result.rows[0]?.id;
    return id ? this.findById(id) : null;
  }

  async list(
    params: SalesOrderListParams,
  ): Promise<{ items: SalesOrderSummaryEntity[]; total: number }> {
    const values: unknown[] = [];
    const conditions: string[] = ['so.is_active'];
    if (params.customer) {
      values.push(`%${params.customer}%`);
      conditions.push(`c.clinic_name ilike $${values.length}`);
    }
    if (params.customerId) {
      values.push(params.customerId);
      conditions.push(`so.customer_id = $${values.length}`);
    }
    if (params.productId) {
      values.push(params.productId);
      conditions.push(`exists (
        select 1 from sales_order_lines sol_product
        where sol_product.sales_order_id = so.id
          and sol_product.product_id = $${values.length}
          and sol_product.is_active
      )`);
    }
    if (params.requestedDate) {
      values.push(params.requestedDate);
      conditions.push(`so.requested_date = $${values.length}`);
    }
    if (params.status) {
      values.push(params.status);
      conditions.push(`so.status = $${values.length}`);
    }
    if (params.orderDateFrom) {
      values.push(params.orderDateFrom);
      conditions.push(`so.order_date >= $${values.length}`);
    }
    if (params.orderDateTo) {
      values.push(params.orderDateTo);
      conditions.push(`so.order_date <= $${values.length}`);
    }
    if (params.purchaseOrderDate) {
      values.push(params.purchaseOrderDate);
      conditions.push(`exists (
        select 1
        from sales_order_lines sol_filter
        join purchase_order_lines pol_filter
          on pol_filter.sales_order_line_id = sol_filter.id and pol_filter.is_active
        join purchase_orders po_filter
          on po_filter.id = pol_filter.purchase_order_id and po_filter.is_active
        where sol_filter.sales_order_id = so.id
          and sol_filter.is_active
          and po_filter.ordered_date = $${values.length}
      )`);
    }
    if (params.arrivalDate) {
      values.push(params.arrivalDate);
      conditions.push(`exists (
        select 1
        from sales_order_lines sol_filter
        join purchase_order_lines pol_filter
          on pol_filter.sales_order_line_id = sol_filter.id and pol_filter.is_active
        join shipments sh_filter
          on sh_filter.purchase_order_id = pol_filter.purchase_order_id and sh_filter.is_active
        where sol_filter.sales_order_id = so.id
          and sol_filter.is_active
          and (sh_filter.delivered_date = $${values.length} or sh_filter.eta = $${values.length})
      )`);
    }
    if (params.receivedDate) {
      values.push(params.receivedDate);
      conditions.push(`exists (
        select 1
        from sales_order_lines sol_filter
        join purchase_order_lines pol_filter
          on pol_filter.sales_order_line_id = sol_filter.id and pol_filter.is_active
        where sol_filter.sales_order_id = so.id
          and sol_filter.is_active
          and pol_filter.received_date = $${values.length}
      )`);
    }
    if (params.search) {
      values.push(`%${params.search}%`);
      const index = values.length;
      conditions.push(`(
        c.clinic_name ilike $${index}
        or so.order_no ilike $${index}
        or so.reception_no::text ilike $${index}
        or so.sales_rep ilike $${index}
        or exists (
          select 1 from sales_order_lines sol3
          join products p3 on p3.id = sol3.product_id
          where sol3.sales_order_id = so.id and sol3.is_active and p3.product_name ilike $${index}
        )
      )`);
    }
    values.push(params.limit, params.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;

    const result = await this.db.query<
      OrderRow & {
        quantity: string | null;
        main_product_name: string | null;
        line_count: string;
        total_count: string;
        status_notes: Array<{ notedOn: string; content: string }> | null;
        scheduled_ship_date: string | null;
        confirmed_ship_date: string | null;
        product_lines: Array<{
          id: string;
          productName: string;
          productCode: string;
          quantity: number;
          orderUnit: string | null;
          pieceQty: number | null;
          lineStatus: string;
        }> | null;
      }
    >(
      `select so.*, c.clinic_name, ca.ship_to_name,
              coalesce(l.quantity, 0) as quantity,
              l.main_product_name,
              coalesce(l.line_count, 0) as line_count,
              coalesce(l.product_lines, '[]'::jsonb) as product_lines,
              coalesce(n.status_notes, '[]'::jsonb) as status_notes,
              count(*) over() as total_count,
              ${paymentStatusSql()} as payment_status,
              pod.scheduled_ship_date,
              pod.confirmed_ship_date
       from sales_orders so
       join customers c on c.id = so.customer_id
       join customer_addresses ca on ca.id = so.ship_to_id
       left join lateral (
         select max(po.scheduled_ship_date) as scheduled_ship_date,
                max(po.confirmed_ship_date) as confirmed_ship_date
         from sales_order_lines sol_po
         join purchase_order_lines pol_po
           on pol_po.sales_order_line_id = sol_po.id and pol_po.is_active
         join purchase_orders po
           on po.id = pol_po.purchase_order_id and po.is_active
         where sol_po.sales_order_id = so.id and sol_po.is_active
       ) pod on true
       left join lateral (
         select sum(sol.quantity) as quantity,
                (array_agg(p.product_name order by p.product_code, sol.id))[1] as main_product_name,
                count(*) as line_count,
                jsonb_agg(
                  jsonb_build_object(
                    'id', sol.id,
                    'productName', p.product_name,
                    'productCode', p.product_code,
                    'quantity', sol.quantity,
                    'orderUnit', sol.order_unit,
                    'pieceQty', sol.piece_qty,
                    'lineStatus', sol.line_status
                  ) order by p.product_code, sol.id
                ) as product_lines
         from sales_order_lines sol
         join products p on p.id = sol.product_id
         where sol.sales_order_id = so.id and sol.is_active
       ) l on true
       left join lateral (
         select jsonb_agg(
                  jsonb_build_object('notedOn', note.noted_on, 'content', note.content)
                  order by note.noted_on desc, note.created_at desc
                ) as status_notes
         from order_status_notes note
         where note.sales_order_id = so.id and note.is_active
       ) n on true
       ${PAYMENT_LATERAL}
       where ${conditions.join(' and ')}
       order by so.order_date desc, so.order_no desc
       limit $${limitIndex} offset $${offsetIndex}`,
      values,
    );

    const items = result.rows.map((row) => ({
      id: row.id,
      orderNo: row.order_no,
      receptionNo: row.reception_no == null ? undefined : toNumber(row.reception_no),
      orderDate: row.order_date,
      customerId: row.customer_id,
      customerName: row.clinic_name,
      shipToId: row.ship_to_id,
      shipToName: row.ship_to_name,
      requestedDate: row.requested_date,
      scheduledShipDate: row.scheduled_ship_date,
      confirmedShipDate: row.confirmed_ship_date,
      status: normalizeSalesOrderStatus(row.status) as SalesOrderStatus,
      totalAmount: toNumber(row.total_amount),
      currency: row.currency,
      quantity: toNumber(row.quantity),
      mainProductName: toStringValue(row.main_product_name),
      lineCount: toNumber(row.line_count),
      paymentStatus: mapPaymentStatus(row.payment_status),
      salesRep: row.sales_rep ?? null,
      statusNotes: row.status_notes ?? [],
      productLines: (row.product_lines ?? []).map((line) => ({
        ...line,
        quantity: toNumber(line.quantity),
        pieceQty: line.pieceQty == null ? null : toNumber(line.pieceQty),
        lineStatus: normalizeSalesOrderLineStatus(line.lineStatus),
      })),
    }));
    return { items, total: toNumber(result.rows[0]?.total_count) };
  }

  async allocateReceptionNo(): Promise<number> {
    const result = await this.db.query<{ reception_no: string }>(
      `select nextval('sales_order_reception_seq') as reception_no`,
    );
    return toNumber(result.rows[0]?.reception_no, 1);
  }

  async generateOrderNo(date: Date, receptionNo?: number): Promise<string> {
    const ymd = date.toISOString().slice(2, 10).replace(/-/g, '');
    const prefix = `so${ymd}-`;
    if (receptionNo !== undefined) {
      return `${prefix}${String(receptionNo).padStart(6, '0')}`;
    }
    await this.db.query(`select pg_advisory_xact_lock(hashtext($1))`, [prefix]);
    const result = await this.db.query<{ next: string }>(
      `select coalesce(max(substring(order_no from '[0-9]+$')::int), 0) + 1 as next
       from sales_orders where order_no like $1`,
      [`${prefix}%`],
    );
    const next = toNumber(result.rows[0]?.next, 1);
    return `${prefix}${String(next).padStart(6, '0')}`;
  }

  async findByIdempotency(
    actorId: string,
    key: string,
  ): Promise<SalesOrderIdempotencyRecord | null> {
    const result = await this.db.query<{ id: string; idempotency_request_hash: string | null }>(
      `select id, idempotency_request_hash
       from sales_orders
       where idempotency_actor_id = $1 and idempotency_key = $2
       limit 1`,
      [actorId, key],
    );
    const row = result.rows[0];
    if (!row) return null;
    return { orderId: row.id, requestHash: row.idempotency_request_hash ?? '' };
  }

  async save(order: SalesOrderEntity, idempotency?: SalesOrderIdempotencyInput): Promise<void> {
    await this.db.query(
      `insert into sales_orders
        (id, order_no, reception_no, order_date, customer_id, ship_to_id, requested_date, status,
         total_amount, currency, note, sales_rep, order_channel, deal_type, billing_note,
         idempotency_key, idempotency_actor_id, idempotency_request_hash,
         is_active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,true)`,
      [
        order.id,
        order.orderNo,
        order.receptionNo ?? null,
        order.orderDate,
        order.customerId,
        order.shipToId,
        order.requestedDate,
        order.status,
        order.totalAmount,
        order.currency,
        order.note,
        order.salesRep,
        order.orderChannel,
        order.dealType,
        order.billingNote,
        idempotency?.key ?? null,
        idempotency?.actorId ?? null,
        idempotency?.requestHash ?? null,
      ],
    );
    for (const line of order.lines) {
      await this.db.query(
        `insert into sales_order_lines
          (id, sales_order_id, product_id, quantity, unit_price, currency, line_status,
           order_unit, piece_qty, product_note, stock_check_status, list_unit_price, discount_rate,
           price_source, order_line_type, is_active)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,true)`,
        [
          line.id,
          order.id,
          line.productId,
          line.quantity,
          line.unitPrice,
          line.currency,
          line.lineStatus,
          line.orderUnit,
          line.pieceQty,
          line.productNote,
          line.stockCheckStatus,
          line.listUnitPrice ?? null,
          line.discountRate ?? null,
          line.priceSource ?? null,
          line.orderLineType ?? 'product',
        ],
      );
    }
  }

  async updateStatus(id: string, status: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update sales_orders set status = $2, updated_by = $3 where id = $1`,
      [id, status, actorId ?? null],
    );
  }

  async updateLineStatus(id: string, status: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update sales_order_lines set line_status = $2, updated_by = $3 where id = $1`,
      [id, status, actorId ?? null],
    );
  }

  async findLinesByIds(ids: string[]): Promise<SalesOrderLineEntity[]> {
    if (ids.length === 0) {
      return [];
    }
    const result = await this.db.query<LineRow>(
      `${LINE_SELECT} where sol.id = any($1::uuid[]) and sol.is_active
       order by sol.created_at, sol.id`,
      [ids],
    );
    return result.rows.map(mapLine);
  }

  async findLinesByOrderId(orderId: string): Promise<SalesOrderLineEntity[]> {
    const result = await this.db.query<LineRow>(
      `${LINE_SELECT} where sol.sales_order_id = $1 and sol.is_active
       order by sol.created_at, sol.id`,
      [orderId],
    );
    return result.rows.map(mapLine);
  }

  async findOrderIdsByLineIds(lineIds: string[]): Promise<string[]> {
    if (lineIds.length === 0) {
      return [];
    }
    const result = await this.db.query<{ sales_order_id: string }>(
      `select distinct sales_order_id from sales_order_lines
       where id = any($1::uuid[]) and is_active`,
      [lineIds],
    );
    return result.rows.map((row) => row.sales_order_id);
  }

  async insertLine(line: SalesOrderLineEntity, actorId?: string): Promise<void> {
    await this.db.query(
      `insert into sales_order_lines
        (id, sales_order_id, product_id, quantity, unit_price, currency, line_status,
         order_unit, piece_qty, product_note, stock_check_status, list_unit_price, discount_rate,
         price_source, order_line_type, is_active, created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,true,$16,$16)`,
      [
        line.id, line.salesOrderId, line.productId, line.quantity, line.unitPrice, line.currency,
        line.lineStatus, line.orderUnit, line.pieceQty, line.productNote, line.stockCheckStatus,
        line.listUnitPrice ?? null, line.discountRate ?? null, line.priceSource ?? null,
        line.orderLineType ?? 'product', actorId ?? null,
      ],
    );
  }

  async updateLine(line: SalesOrderLineEntity, actorId?: string): Promise<void> {
    await this.db.query(
      `update sales_order_lines set
         product_id = $3, quantity = $4, unit_price = $5, currency = $6,
         order_unit = $7, piece_qty = $8, product_note = $9,
         list_unit_price = $10, discount_rate = $11, price_source = $12,
         order_line_type = $13, updated_by = $14
       where id = $1 and sales_order_id = $2 and is_active`,
      [
        line.id, line.salesOrderId, line.productId, line.quantity, line.unitPrice, line.currency,
        line.orderUnit, line.pieceQty, line.productNote, line.listUnitPrice ?? null,
        line.discountRate ?? null, line.priceSource ?? null, line.orderLineType ?? 'product',
        actorId ?? null,
      ],
    );
  }

  async cancelLines(orderId: string, lineIds: string[], actorId?: string): Promise<void> {
    await this.db.query(
      `update sales_order_lines set line_status = '取消', updated_by = $3
       where sales_order_id = $1 and id = any($2::uuid[]) and is_active`,
      [orderId, lineIds, actorId ?? null],
    );
  }

  async updateTotalAmount(orderId: string, totalAmount: number, actorId?: string): Promise<void> {
    await this.db.query(
      `update sales_orders set total_amount = $2, updated_by = $3 where id = $1 and is_active`,
      [orderId, totalAmount, actorId ?? null],
    );
  }

  async cancel(id: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update sales_order_lines set line_status = '取消', updated_by = $2
       where sales_order_id = $1 and is_active`,
      [id, actorId ?? null],
    );
    await this.db.query(
      `update sales_orders set status = '取消', updated_by = $2 where id = $1`,
      [id, actorId ?? null],
    );
  }

  async updateManagement(
    id: string,
    input: UpdateSalesOrderManagementInput,
    actorId?: string,
  ): Promise<void> {
    const header = buildPartialUpdate(input, ORDER_MANAGEMENT_COLUMNS, 2);
    if (header.sets.length > 0) {
      const values = [...header.values, actorId ?? null];
      await this.db.query(
        `update sales_orders set ${header.sets.join(', ')}, updated_by = $${values.length + 1}
         where id = $1`,
        [id, ...values],
      );
    }
    for (const line of input.lines ?? []) {
      const update = buildPartialUpdate(line, LINE_MANAGEMENT_COLUMNS, 3);
      if (update.sets.length === 0) {
        continue;
      }
      const values = [...update.values, actorId ?? null];
      await this.db.query(
        `update sales_order_lines set ${update.sets.join(', ')}, updated_by = $${values.length + 2}
         where id = $1 and sales_order_id = $2`,
        [line.id, id, ...values],
      );
    }
  }

  async countByOrderDate(date: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      `select count(*) as count from sales_orders where order_date = $1 and is_active`,
      [date],
    );
    return toNumber(result.rows[0]?.count);
  }

  async countByStatus(status: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      `select count(*) as count from sales_orders where status = $1 and is_active`,
      [status],
    );
    return toNumber(result.rows[0]?.count);
  }

  async countByStatuses(): Promise<Record<string, number>> {
    const result = await this.db.query<{ status: string; count: string }>(
      `select status, count(*) as count from sales_orders where is_active group by status`,
    );
    const counts: Record<string, number> = {};
    for (const row of result.rows) {
      counts[row.status] = toNumber(row.count);
    }
    return counts;
  }

  async countByOrderMonth(month: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      `select count(*) as count from sales_orders
       where is_active
         and order_date >= $1::date
         and order_date < ($1::date + interval '1 month')`,
      [`${month}-01`],
    );
    return toNumber(result.rows[0]?.count);
  }
}

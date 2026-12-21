import type {
  PurchaseOrderEntity,
  PurchaseOrderLineEntity,
  PurchaseOrderSummaryEntity,
  UpdatePurchaseOrderManagementInput,
  UpdatePurchaseOrderInput,
} from '../domain/entities/purchase-order.entity.js';
import { normalizePurchaseOrderStatus } from '../domain/entities/status-mapper.js';
import type { PurchaseOrderStatus } from '../domain/entities/status.js';
import type {
  IPurchaseOrderRepository,
  PurchaseOrderListParams,
  ReceiveUpdateData,
} from '../domain/repositories/purchase-order.repository.interface.js';
import { toNullableNumber, toNullableString, toNumber, type Queryable } from './database.js';
import { buildPartialUpdate } from './sql-support.js';

const PO_MANAGEMENT_COLUMNS = {
  boxStatus: 'box_status',
  packingListStatus: 'packing_list_status',
  payoneerSubmittedDate: 'payoneer_submitted_date',
} as const;

interface PoRow {
  id: string;
  po_no: string;
  supplier_id: string;
  supplier_name?: string;
  ordered_date: string;
  promised_date: string | null;
  scheduled_ship_date: string | null;
  confirmed_ship_date: string | null;
  cancel_reason: string | null;
  cancelled_at: string | null;
  currency: string;
  total_amount: string;
  status: string;
  note: string | null;
  box_status: string | null;
  packing_list_status: string | null;
  payoneer_submitted_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface PoLineRow {
  id: string;
  purchase_order_id: string;
  product_id: string;
  product_code?: string;
  product_name?: string;
  model_no?: string;
  quantity: number;
  unit_cost: string;
  currency: string;
  sales_order_line_id: string | null;
  applied_hs_code: string | null;
  duty_rate: string | null;
  duty_amount: string | null;
  duty_currency: string;
  received_date: string | null;
  inspector_id: string | null;
  good_qty: number | null;
  defect_qty: number | null;
  damaged_qty: number | null;
  claim_status: string | null;
  claim_note: string | null;
  is_active: boolean;
}

function mapPoLine(row: PoLineRow): PurchaseOrderLineEntity {
  return {
    id: row.id,
    purchaseOrderId: row.purchase_order_id,
    productId: row.product_id,
    productCode: row.product_code,
    productName: row.product_name,
    modelNo: row.model_no,
    quantity: row.quantity,
    unitCost: toNumber(row.unit_cost),
    currency: row.currency,
    salesOrderLineId: row.sales_order_line_id,
    appliedHsCode: row.applied_hs_code,
    dutyRate: toNullableNumber(row.duty_rate),
    dutyAmount: toNullableNumber(row.duty_amount),
    dutyCurrency: row.duty_currency,
    receivedDate: row.received_date,
    inspectorId: row.inspector_id,
    goodQty: row.good_qty,
    defectQty: row.defect_qty,
    damagedQty: row.damaged_qty,
    claimStatus: row.claim_status,
    claimNote: row.claim_note,
    isActive: row.is_active,
  };
}

const PO_LINE_SELECT = `
  select pol.*, p.product_code, p.product_name, p.model_no
  from purchase_order_lines pol
  join products p on p.id = pol.product_id
`;

export class PgPurchaseOrderRepository implements IPurchaseOrderRepository {
  constructor(private readonly db: Queryable) {}

  async findById(id: string): Promise<PurchaseOrderEntity | null> {
    const result = await this.db.query<PoRow>(
      `select po.*, s.supplier_name
       from purchase_orders po
       join suppliers s on s.id = po.supplier_id
       where po.id = $1 and po.is_active`,
      [id],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return this.mapWithLines(row);
  }

  async findByPoNo(poNo: string): Promise<PurchaseOrderEntity | null> {
    const result = await this.db.query<{ id: string }>(
      `select id from purchase_orders where po_no = $1 and is_active`,
      [poNo],
    );
    const id = result.rows[0]?.id;
    return id ? this.findById(id) : null;
  }

  async findByOrderLineId(salesOrderLineId: string): Promise<PurchaseOrderEntity | null> {
    const result = await this.db.query<{ purchase_order_id: string }>(
      `select purchase_order_id from purchase_order_lines
       where sales_order_line_id = $1 and is_active limit 1`,
      [salesOrderLineId],
    );
    const id = result.rows[0]?.purchase_order_id;
    return id ? this.findById(id) : null;
  }

  async findLineById(purchaseOrderLineId: string): Promise<PurchaseOrderLineEntity | null> {
    const result = await this.db.query<PoLineRow>(
      `${PO_LINE_SELECT} where pol.id = $1 and pol.is_active`,
      [purchaseOrderLineId],
    );
    const row = result.rows[0];
    return row ? mapPoLine(row) : null;
  }

  async findLinesByOrderId(purchaseOrderId: string): Promise<PurchaseOrderLineEntity[]> {
    const result = await this.db.query<PoLineRow>(
      `${PO_LINE_SELECT} where pol.purchase_order_id = $1 and pol.is_active
       order by pol.created_at, pol.id`,
      [purchaseOrderId],
    );
    return result.rows.map(mapPoLine);
  }

  private async mapWithLines(row: PoRow): Promise<PurchaseOrderEntity> {
    const lines = await this.findLinesByOrderId(row.id);
    return {
      id: row.id,
      poNo: row.po_no,
      supplierId: row.supplier_id,
      supplierName: row.supplier_name,
      orderedDate: row.ordered_date,
      promisedDate: row.promised_date,
      scheduledShipDate: row.scheduled_ship_date ?? row.promised_date,
      confirmedShipDate: row.confirmed_ship_date,
      cancelReason: row.cancel_reason,
      cancelledAt: row.cancelled_at,
      currency: row.currency,
      totalAmount: toNumber(row.total_amount),
      status: normalizePurchaseOrderStatus(row.status),
      note: row.note,
      boxStatus: row.box_status,
      packingListStatus: row.packing_list_status,
      payoneerSubmittedDate: row.payoneer_submitted_date,
      isActive: row.is_active,
      lines,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async generatePoNo(date: Date): Promise<string> {
    const ymd = date.toISOString().slice(2, 10).replace(/-/g, '');
    const prefix = `po${ymd}-`;
    await this.db.query(`select pg_advisory_xact_lock(hashtext($1))`, [prefix]);
    const result = await this.db.query<{ next: string }>(
      `select coalesce(max(substring(po_no from '[0-9]+$')::int), 0) + 1 as next
       from purchase_orders where po_no like $1`,
      [`${prefix}%`],
    );
    return `${prefix}${String(toNumber(result.rows[0]?.next, 1)).padStart(2, '0')}`;
  }

  async save(po: PurchaseOrderEntity): Promise<void> {
    await this.db.query(
      `insert into purchase_orders
        (id, po_no, supplier_id, ordered_date, promised_date, scheduled_ship_date,
         confirmed_ship_date, currency, total_amount, status, note,
         box_status, packing_list_status, payoneer_submitted_date, is_active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true)`,
      [
        po.id,
        po.poNo,
        po.supplierId,
        po.orderedDate,
        po.scheduledShipDate,
        po.scheduledShipDate,
        po.confirmedShipDate,
        po.currency,
        po.totalAmount,
        po.status,
        po.note,
        po.boxStatus,
        po.packingListStatus,
        po.payoneerSubmittedDate,
      ],
    );
    for (const line of po.lines) {
      await this.db.query(
        `insert into purchase_order_lines
          (id, purchase_order_id, product_id, quantity, unit_cost, currency,
           sales_order_line_id, applied_hs_code, duty_rate, duty_amount, duty_currency, is_active)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true)`,
        [
          line.id,
          po.id,
          line.productId,
          line.quantity,
          line.unitCost,
          line.currency,
          line.salesOrderLineId,
          line.appliedHsCode,
          line.dutyRate,
          line.dutyAmount,
          line.dutyCurrency,
        ],
      );
    }
  }

  async updateStatus(id: string, status: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update purchase_orders set status = $2, updated_by = $3 where id = $1`,
      [id, status, actorId ?? null],
    );
  }

  async cancel(id: string, reason: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update purchase_orders
       set status = '取消', cancel_reason = $2, cancelled_at = now(), updated_by = $3
       where id = $1`,
      [id, reason, actorId ?? null],
    );
  }

  async findWorkflowSignals(id: string): Promise<{
    lines: PurchaseOrderLineEntity[];
    hasShippedTransport: boolean;
  } | null> {
    const po = await this.db.query<{ id: string }>(
      `select id from purchase_orders where id = $1 and is_active`,
      [id],
    );
    if (!po.rows[0]) return null;
    const lines = await this.findLinesByOrderId(id);
    const shipped = await this.db.query<{ exists: boolean }>(
      `select exists(
         select 1 from shipments
         where purchase_order_id = $1 and is_active
           and direction in ('international', 'direct')
           and shipped_date is not null
       ) as exists`,
      [id],
    );
    return { lines, hasShippedTransport: shipped.rows[0]?.exists ?? false };
  }

  async updateManagement(
    id: string,
    input: UpdatePurchaseOrderManagementInput,
    actorId?: string,
  ): Promise<void> {
    const { sets, values } = buildPartialUpdate(input, PO_MANAGEMENT_COLUMNS, 2);
    if (sets.length === 0) {
      return;
    }
    const actorIndex = values.length + 2;
    await this.db.query(
      `update purchase_orders set ${sets.join(', ')}, updated_by = $${actorIndex} where id = $1`,
      [id, ...values, actorId ?? null],
    );
  }

  async supplierExists(id: string): Promise<boolean> {
    const result = await this.db.query<{ exists: boolean }>(
      `select exists(select 1 from suppliers where id = $1 and is_active) as exists`,
      [id],
    );
    return result.rows[0]?.exists ?? false;
  }

  async updateEditable(id: string, input: UpdatePurchaseOrderInput, actorId?: string): Promise<void> {
    const totalAmount = input.lines.reduce((total, line) => total + line.quantity * line.unitCost, 0);
    await this.db.query(
      `update purchase_orders set supplier_id=$2, ordered_date=$3, scheduled_ship_date=$4,
         confirmed_ship_date=$5, promised_date=$4,
         currency=$6, total_amount=$7, note=$8, box_status=$9, packing_list_status=$10,
         payoneer_submitted_date=$11, updated_by=$12
       where id=$1 and is_active`,
      [id, input.supplierId, input.orderedDate, input.scheduledShipDate, input.confirmedShipDate,
       input.currency, totalAmount, input.note, input.boxStatus, input.packingListStatus,
       input.payoneerSubmittedDate, actorId ?? null],
    );
    for (const line of input.lines) {
      await this.db.query(
        `update purchase_order_lines set quantity=$3, unit_cost=$4, currency=$5, updated_by=$6
         where id=$1 and purchase_order_id=$2 and is_active`,
        [line.id, id, line.quantity, line.unitCost, input.currency, actorId ?? null],
      );
    }
  }

  async addLines(id: string, lines: PurchaseOrderLineEntity[], actorId?: string): Promise<void> {
    for (const line of lines) {
      await this.db.query(
        `insert into purchase_order_lines
          (id, purchase_order_id, product_id, quantity, unit_cost, currency,
           sales_order_line_id, applied_hs_code, duty_rate, duty_amount, duty_currency,
           is_active, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12,$12)`,
        [line.id, id, line.productId, line.quantity, line.unitCost, line.currency,
         line.salesOrderLineId, line.appliedHsCode, line.dutyRate, line.dutyAmount,
         line.dutyCurrency, actorId ?? null],
      );
    }
    await this.db.query(
      `update purchase_orders po set total_amount = (
         select coalesce(sum(quantity * unit_cost), 0)
         from purchase_order_lines where purchase_order_id = po.id and is_active
       ), updated_by = $2 where po.id = $1`,
      [id, actorId ?? null],
    );
  }

  async updateReceived(orderLineId: string, data: ReceiveUpdateData): Promise<void> {
    await this.db.query(
      `update purchase_order_lines set
         received_date = $2,
         good_qty = $3,
         defect_qty = $4,
         damaged_qty = $5,
         inspector_id = $6,
         claim_status = $7,
         claim_note = $8,
         updated_by = $6
       where id = $1`,
      [
        orderLineId,
        data.receivedDate,
        data.goodQty,
        data.defectQty,
        data.damagedQty,
        data.inspectorId,
        data.claimStatus ?? (data.defectQty + data.damagedQty > 0 ? 'メーカーへ連絡' : 'なし'),
        data.claimNote ?? null,
      ],
    );
  }

  async hasActiveDownstream(id: string): Promise<boolean> {
    const result = await this.db.query<{ has_downstream: boolean }>(
      `select (
         exists(select 1 from import_applications where purchase_order_id = $1 and is_active)
         or exists(select 1 from shipments where purchase_order_id = $1 and is_active)
         or exists(
           select 1 from lots l
           join purchase_order_lines pol on pol.id = l.purchase_order_line_id
           where pol.purchase_order_id = $1 and l.is_active
         )
       ) as has_downstream`,
      [id],
    );
    return result.rows[0]?.has_downstream ?? false;
  }

  async delete(id: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update purchase_order_lines
       set is_active = false, updated_by = $2
       where purchase_order_id = $1 and is_active`,
      [id, actorId ?? null],
    );
    await this.db.query(
      `update purchase_orders
       set is_active = false, updated_by = $2
       where id = $1 and is_active`,
      [id, actorId ?? null],
    );
  }

  async list(
    params: PurchaseOrderListParams,
  ): Promise<{ items: PurchaseOrderSummaryEntity[]; total: number }> {
    const values: unknown[] = [];
    const conditions: string[] = ['po.is_active'];
    if (params.status) {
      values.push(params.status);
      conditions.push(`po.status = $${values.length}`);
    }
    if (params.customerId) {
      values.push(params.customerId);
      conditions.push(`exists (
        select 1 from purchase_order_lines filter_pol
        join sales_order_lines filter_sol on filter_sol.id = filter_pol.sales_order_line_id and filter_sol.is_active
        join sales_orders filter_so on filter_so.id = filter_sol.sales_order_id and filter_so.is_active
        where filter_pol.purchase_order_id = po.id and filter_pol.is_active
          and filter_so.customer_id = $${values.length}
      )`);
    }
    if (params.orderDateFrom) {
      values.push(params.orderDateFrom);
      conditions.push(`exists (
        select 1 from purchase_order_lines filter_pol
        join sales_order_lines filter_sol on filter_sol.id = filter_pol.sales_order_line_id and filter_sol.is_active
        join sales_orders filter_so on filter_so.id = filter_sol.sales_order_id and filter_so.is_active
        where filter_pol.purchase_order_id = po.id and filter_pol.is_active
          and filter_so.order_date >= $${values.length}
      )`);
    }
    if (params.orderDateTo) {
      values.push(params.orderDateTo);
      conditions.push(`exists (
        select 1 from purchase_order_lines filter_pol
        join sales_order_lines filter_sol on filter_sol.id = filter_pol.sales_order_line_id and filter_sol.is_active
        join sales_orders filter_so on filter_so.id = filter_sol.sales_order_id and filter_so.is_active
        where filter_pol.purchase_order_id = po.id and filter_pol.is_active
          and filter_so.order_date <= $${values.length}
      )`);
    }
    values.push(params.limit, params.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;

    const result = await this.db.query<
      PoRow & {
        line_count: string;
        total_quantity: string | null;
        sales_order_no: string | null;
        total_count: string;
      }
    >(
      `select po.*, s.supplier_name,
              coalesce(l.line_count, 0) as line_count,
              coalesce(l.total_quantity, 0) as total_quantity,
              l.sales_order_no,
              count(*) over() as total_count
       from purchase_orders po
       join suppliers s on s.id = po.supplier_id
       left join lateral (
         select count(*) as line_count,
                sum(pol.quantity) as total_quantity,
                string_agg(distinct so.order_no, ' / ' order by so.order_no) as sales_order_no
         from purchase_order_lines pol
         left join sales_order_lines sol on sol.id = pol.sales_order_line_id and sol.is_active
         left join sales_orders so on so.id = sol.sales_order_id and so.is_active
         where pol.purchase_order_id = po.id and pol.is_active
       ) l on true
       where ${conditions.join(' and ')}
       order by po.ordered_date desc, po.po_no desc
       limit $${limitIndex} offset $${offsetIndex}`,
      values,
    );

    const items = result.rows.map((row) => ({
      id: row.id,
      poNo: row.po_no,
      salesOrderNo: row.sales_order_no,
      supplierName: row.supplier_name ?? '',
      orderedDate: row.ordered_date,
      promisedDate: row.promised_date,
      scheduledShipDate: row.scheduled_ship_date ?? row.promised_date,
      confirmedShipDate: row.confirmed_ship_date,
      currency: row.currency,
      totalAmount: toNumber(row.total_amount),
      status: normalizePurchaseOrderStatus(row.status) as PurchaseOrderStatus,
      boxStatus: row.box_status,
      packingListStatus: row.packing_list_status,
      payoneerSubmittedDate: row.payoneer_submitted_date,
      lineCount: toNumber(row.line_count),
      totalQuantity: toNumber(row.total_quantity),
    }));
    return { items, total: toNumber(result.rows[0]?.total_count) };
  }
}

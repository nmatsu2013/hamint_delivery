import type {
  QuotationEntity,
  QuotationLineEntity,
  QuotationSummaryEntity,
} from '../domain/entities/quotation.entity.js';
import type {
  IQuotationRepository,
  QuotationListParams,
  QuotationUpdateData,
} from '../domain/repositories/quotation.repository.interface.js';
import { toNullableNumber, toNumber, type Queryable } from './database.js';
import { buildPartialUpdate } from './sql-support.js';

interface QuotationRow {
  id: string;
  quotation_no: string;
  customer_id: string;
  customer_name?: string;
  sales_rep: string | null;
  requested_date: string | null;
  request_method: string | null;
  sent_date: string | null;
  ordered_date: string | null;
  sales_order_id: string | null;
  sales_order_no?: string | null;
  note: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface QuotationLineRow {
  id: string;
  quotation_id: string;
  line_no: number;
  product_id: string;
  product_code?: string;
  product_name?: string;
  quantity: number;
  order_unit: string | null;
  piece_qty: number | null;
  unit_price: string | null;
  currency: string;
  line_note: string | null;
}

const QUOTATION_UPDATE_COLUMNS = {
  salesRep: 'sales_rep',
  requestedDate: 'requested_date',
  requestMethod: 'request_method',
  sentDate: 'sent_date',
  note: 'note',
} as const;

function mapQuotationLine(row: QuotationLineRow): QuotationLineEntity {
  return {
    id: row.id,
    quotationId: row.quotation_id,
    lineNo: row.line_no,
    productId: row.product_id,
    productCode: row.product_code,
    productName: row.product_name,
    quantity: row.quantity,
    orderUnit: row.order_unit,
    pieceQty: row.piece_qty,
    unitPrice: toNullableNumber(row.unit_price),
    currency: row.currency,
    lineNote: row.line_note,
  };
}

function deriveQuotationStatus(
  sentDate: string | null,
  salesOrderId: string | null,
): '未送付' | '送付済' | '受注済' {
  if (salesOrderId) return '受注済';
  if (sentDate) return '送付済';
  return '未送付';
}

export class PgQuotationRepository implements IQuotationRepository {
  constructor(private readonly db: Queryable) {}

  async findById(id: string): Promise<QuotationEntity | null> {
    const result = await this.db.query<QuotationRow>(
      `select q.*, c.clinic_name as customer_name, so.order_no as sales_order_no
       from quotations q
       join customers c on c.id = q.customer_id
       left join sales_orders so on so.id = q.sales_order_id
       where q.id = $1 and q.is_active`,
      [id],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    const lineResult = await this.db.query<QuotationLineRow>(
      `select ql.*, p.product_code, p.product_name
       from quotation_lines ql
       join products p on p.id = ql.product_id
       where ql.quotation_id = $1 and ql.is_active
       order by ql.line_no asc, ql.created_at asc`,
      [row.id],
    );
    return {
      id: row.id,
      quotationNo: row.quotation_no,
      customerId: row.customer_id,
      customerName: row.customer_name,
      salesRep: row.sales_rep,
      requestedDate: row.requested_date,
      requestMethod: row.request_method,
      sentDate: row.sent_date,
      orderedDate: row.ordered_date,
      salesOrderId: row.sales_order_id,
      salesOrderNo: row.sales_order_no ?? null,
      note: row.note,
      isActive: row.is_active,
      lines: lineResult.rows.map(mapQuotationLine),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async findByQuotationNo(quotationNo: string): Promise<QuotationEntity | null> {
    const result = await this.db.query<{ id: string }>(
      `select id from quotations where quotation_no = $1 and is_active`,
      [quotationNo],
    );
    const id = result.rows[0]?.id;
    return id ? this.findById(id) : null;
  }

  async list(
    params: QuotationListParams,
  ): Promise<{ items: QuotationSummaryEntity[]; total: number }> {
    const values: unknown[] = [];
    const conditions: string[] = ['q.is_active'];

    if (params.customerId) {
      values.push(params.customerId);
      conditions.push(`q.customer_id = $${values.length}`);
    }
    if (params.search) {
      values.push(`%${params.search}%`);
      conditions.push(
        `(q.quotation_no ilike $${values.length} or c.clinic_name ilike $${values.length} or coalesce(q.sales_rep, '') ilike $${values.length})`,
      );
    }
    if (params.status === '未送付') {
      conditions.push(`q.sent_date is null and q.sales_order_id is null`);
    } else if (params.status === '送付済') {
      conditions.push(`q.sent_date is not null and q.sales_order_id is null`);
    } else if (params.status === '受注済') {
      conditions.push(`q.sales_order_id is not null`);
    }

    values.push(params.limit, params.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;

    const result = await this.db.query<
      QuotationRow & { line_count: string; total_count: string }
    >(
      `select q.*, c.clinic_name as customer_name, so.order_no as sales_order_no,
              coalesce(l.line_count, 0) as line_count,
              count(*) over() as total_count
       from quotations q
       join customers c on c.id = q.customer_id
       left join sales_orders so on so.id = q.sales_order_id
       left join lateral (
         select count(*) as line_count
         from quotation_lines ql
         where ql.quotation_id = q.id and ql.is_active
       ) l on true
       where ${conditions.join(' and ')}
       order by coalesce(q.requested_date, q.created_at::date) desc, q.quotation_no desc
       limit $${limitIndex} offset $${offsetIndex}`,
      values,
    );

    const items: QuotationSummaryEntity[] = result.rows.map((row) => ({
      id: row.id,
      quotationNo: row.quotation_no,
      customerId: row.customer_id,
      customerName: row.customer_name ?? '',
      salesRep: row.sales_rep,
      requestedDate: row.requested_date,
      requestMethod: row.request_method,
      sentDate: row.sent_date,
      orderedDate: row.ordered_date,
      salesOrderId: row.sales_order_id,
      salesOrderNo: row.sales_order_no ?? null,
      status: deriveQuotationStatus(row.sent_date, row.sales_order_id),
      lineCount: toNumber(row.line_count),
    }));

    return { items, total: toNumber(result.rows[0]?.total_count) };
  }

  async save(quotation: QuotationEntity, lines: QuotationLineEntity[]): Promise<void> {
    await this.db.query(
      `insert into quotations
        (id, quotation_no, customer_id, sales_rep, requested_date, request_method,
         sent_date, ordered_date, sales_order_id, note, is_active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)`,
      [
        quotation.id,
        quotation.quotationNo,
        quotation.customerId,
        quotation.salesRep,
        quotation.requestedDate,
        quotation.requestMethod,
        quotation.sentDate,
        quotation.orderedDate,
        quotation.salesOrderId,
        quotation.note,
      ],
    );
    await this.insertLines(quotation.id, lines);
  }

  private async insertLines(
    quotationId: string,
    lines: QuotationLineEntity[],
    actorId?: string,
  ): Promise<void> {
    for (const line of lines) {
      await this.db.query(
        `insert into quotation_lines
          (id, quotation_id, line_no, product_id, quantity, order_unit, piece_qty,
           unit_price, currency, line_note, is_active, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11,$11)`,
        [
          line.id,
          quotationId,
          line.lineNo,
          line.productId,
          line.quantity,
          line.orderUnit,
          line.pieceQty,
          line.unitPrice,
          line.currency,
          line.lineNote,
          actorId ?? null,
        ],
      );
    }
  }

  async update(id: string, partial: QuotationUpdateData, actorId?: string): Promise<void> {
    const { sets, values } = buildPartialUpdate(partial, QUOTATION_UPDATE_COLUMNS, 2);
    if (sets.length === 0) {
      return;
    }
    const actorIndex = values.length + 2;
    await this.db.query(
      `update quotations set ${sets.join(', ')}, updated_by = $${actorIndex} where id = $1`,
      [id, ...values, actorId ?? null],
    );
  }

  async replaceLines(
    id: string,
    lines: QuotationLineEntity[],
    actorId?: string,
  ): Promise<void> {
    // 物理削除して line_no の UNIQUE 制約との衝突を避ける（論理削除のみだと同番号で再挿入できない）。
    await this.db.query(`delete from quotation_lines where quotation_id = $1`, [id]);
    await this.insertLines(id, lines, actorId);
  }

  async linkSalesOrder(
    id: string,
    salesOrderId: string,
    orderedDate: string,
    actorId?: string,
  ): Promise<void> {
    await this.db.query(
      `update quotations
       set sales_order_id = $2, ordered_date = $3, updated_by = $4
       where id = $1`,
      [id, salesOrderId, orderedDate, actorId ?? null],
    );
  }

  async generateQuotationNo(date: Date): Promise<string> {
    const ymd = date.toISOString().slice(2, 10).replace(/-/g, '');
    const prefix = `見${ymd}-`;
    await this.db.query(`select pg_advisory_xact_lock(hashtext($1))`, [prefix]);
    const result = await this.db.query<{ next: string }>(
      `select coalesce(max(substring(quotation_no from '[0-9]+$')::int), 0) + 1 as next
       from quotations where quotation_no like $1`,
      [`${prefix}%`],
    );
    return `${prefix}${String(toNumber(result.rows[0]?.next, 1)).padStart(2, '0')}`;
  }
}

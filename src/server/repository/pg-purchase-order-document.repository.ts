import type {
  PurchaseOrderDocumentEntity,
  PurchaseOrderDocumentLineEntity,
  PurchaseOrderDocumentSummaryEntity,
  PurchaseOrderDocumentStatus,
} from '../domain/entities/purchase-order-document.entity.js';
import type {
  IPurchaseOrderDocumentRepository,
  PurchaseOrderDocumentListParams,
} from '../domain/repositories/purchase-order-document.repository.interface.js';
import { toNumber, type Queryable } from './database.js';

interface DocumentRow {
  id: string;
  document_no: string;
  status: PurchaseOrderDocumentStatus;
  order_date: string;
  shipping_date: string | null;
  reservation_date: string | null;
  currency: string;
  supplier_name: string;
  supplier_contact: string | null;
  supplier_tel: string | null;
  recipient_company: string | null;
  recipient_name: string | null;
  recipient_address: string | null;
  recipient_tel: string | null;
  issuer_name: string;
  issuer_contact: string | null;
  issuer_tel: string | null;
  introduction: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

interface LineRow {
  id: string;
  document_id: string;
  line_no: number;
  product_name: string;
  product_code: string | null;
  quantity: string;
  unit_price: string;
  line_note: string | null;
}

function mapLine(row: LineRow): PurchaseOrderDocumentLineEntity {
  return {
    id: row.id,
    documentId: row.document_id,
    lineNo: row.line_no,
    productName: row.product_name,
    productCode: row.product_code,
    quantity: toNumber(row.quantity),
    unitPrice: toNumber(row.unit_price),
    lineNote: row.line_note,
  };
}

export class PgPurchaseOrderDocumentRepository implements IPurchaseOrderDocumentRepository {
  constructor(private readonly db: Queryable) {}

  async findById(id: string): Promise<PurchaseOrderDocumentEntity | null> {
    const result = await this.db.query<DocumentRow>(
      `select * from purchase_order_documents where id = $1 and is_active`,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    const linesResult = await this.db.query<LineRow>(
      `select * from purchase_order_document_lines where document_id = $1 order by line_no`,
      [id],
    );
    const lines = linesResult.rows.map(mapLine);
    return {
      id: row.id,
      documentNo: row.document_no,
      status: row.status,
      orderDate: row.order_date,
      shippingDate: row.shipping_date,
      reservationDate: row.reservation_date,
      currency: row.currency,
      supplierName: row.supplier_name,
      supplierContact: row.supplier_contact,
      supplierTel: row.supplier_tel,
      recipientCompany: row.recipient_company,
      recipientName: row.recipient_name,
      recipientAddress: row.recipient_address,
      recipientTel: row.recipient_tel,
      issuerName: row.issuer_name,
      issuerContact: row.issuer_contact,
      issuerTel: row.issuer_tel,
      introduction: row.introduction,
      note: row.note,
      totalAmount: lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
      lines,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async list(params: PurchaseOrderDocumentListParams): Promise<{ items: PurchaseOrderDocumentSummaryEntity[]; total: number }> {
    const values: unknown[] = [];
    const conditions = ['d.is_active'];
    if (params.search) {
      values.push(`%${params.search}%`);
      conditions.push(`(d.document_no ilike $${values.length} or d.supplier_name ilike $${values.length} or coalesce(d.recipient_company, '') ilike $${values.length})`);
    }
    if (params.status) {
      values.push(params.status);
      conditions.push(`d.status = $${values.length}`);
    }
    values.push(params.limit, params.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;
    const result = await this.db.query<DocumentRow & { line_count: string; total_amount: string; total_count: string }>(
      `select d.*, coalesce(lines.line_count, 0) as line_count,
              coalesce(lines.total_amount, 0) as total_amount,
              count(*) over() as total_count
       from purchase_order_documents d
       left join lateral (
         select count(*) as line_count, sum(quantity * unit_price) as total_amount
         from purchase_order_document_lines l where l.document_id = d.id
       ) lines on true
       where ${conditions.join(' and ')}
       order by d.order_date desc, d.document_no desc
       limit $${limitIndex} offset $${offsetIndex}`,
      values,
    );
    return {
      items: result.rows.map((row) => ({
        id: row.id,
        documentNo: row.document_no,
        status: row.status,
        orderDate: row.order_date,
        shippingDate: row.shipping_date,
        currency: row.currency,
        supplierName: row.supplier_name,
        recipientCompany: row.recipient_company,
        lineCount: toNumber(row.line_count),
        totalAmount: toNumber(row.total_amount),
        updatedAt: row.updated_at,
      })),
      total: toNumber(result.rows[0]?.total_count),
    };
  }

  async generateDocumentNo(date: Date): Promise<string> {
    const ymd = date.toISOString().slice(2, 10).replace(/-/g, '');
    const prefix = `PO-${ymd}-`;
    await this.db.query(`select pg_advisory_xact_lock(hashtext($1))`, [prefix]);
    const result = await this.db.query<{ next: string }>(
      `select coalesce(max(substring(document_no from '[0-9]+$')::int), 0) + 1 as next
       from purchase_order_documents where document_no like $1`,
      [`${prefix}%`],
    );
    return `${prefix}${String(toNumber(result.rows[0]?.next, 1)).padStart(2, '0')}`;
  }

  async save(document: PurchaseOrderDocumentEntity, lines: PurchaseOrderDocumentLineEntity[], actorId: string): Promise<void> {
    await this.db.query(
      `insert into purchase_order_documents
       (id, document_no, status, order_date, shipping_date, reservation_date, currency,
        supplier_name, supplier_contact, supplier_tel, recipient_company, recipient_name,
        recipient_address, recipient_tel, issuer_name, issuer_contact, issuer_tel,
        introduction, note, created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$20)`,
      [document.id, document.documentNo, document.status, document.orderDate, document.shippingDate,
       document.reservationDate, document.currency, document.supplierName, document.supplierContact,
       document.supplierTel, document.recipientCompany, document.recipientName, document.recipientAddress,
       document.recipientTel, document.issuerName, document.issuerContact, document.issuerTel,
       document.introduction, document.note, actorId],
    );
    await this.insertLines(document.id, lines, actorId);
  }

  async update(document: PurchaseOrderDocumentEntity, lines: PurchaseOrderDocumentLineEntity[], actorId: string): Promise<void> {
    await this.db.query(
      `update purchase_order_documents set status=$2, order_date=$3, shipping_date=$4,
       reservation_date=$5, currency=$6, supplier_name=$7, supplier_contact=$8, supplier_tel=$9,
       recipient_company=$10, recipient_name=$11, recipient_address=$12, recipient_tel=$13,
       issuer_name=$14, issuer_contact=$15, issuer_tel=$16, introduction=$17, note=$18, updated_by=$19
       where id=$1 and is_active`,
      [document.id, document.status, document.orderDate, document.shippingDate, document.reservationDate,
       document.currency, document.supplierName, document.supplierContact, document.supplierTel,
       document.recipientCompany, document.recipientName, document.recipientAddress, document.recipientTel,
       document.issuerName, document.issuerContact, document.issuerTel, document.introduction,
       document.note, actorId],
    );
    await this.db.query(`delete from purchase_order_document_lines where document_id=$1`, [document.id]);
    await this.insertLines(document.id, lines, actorId);
  }

  private async insertLines(documentId: string, lines: PurchaseOrderDocumentLineEntity[], actorId: string): Promise<void> {
    for (const line of lines) {
      await this.db.query(
        `insert into purchase_order_document_lines
         (id, document_id, line_no, product_name, product_code, quantity, unit_price, line_note, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
        [line.id, documentId, line.lineNo, line.productName, line.productCode,
         line.quantity, line.unitPrice, line.lineNote, actorId],
      );
    }
  }
}

import type {
  InvoiceDocumentEntity,
  InvoiceDocumentSnapshot,
  InvoiceSendHistoryEntity,
} from '../domain/entities/invoice-document.entity.js';
import type { IInvoiceDocumentRepository } from '../domain/repositories/invoice-document.repository.interface.js';
import { toNumber, type Queryable } from './database.js';

interface DocumentRow {
  id: string;
  invoice_id: string;
  version_no: number;
  snapshot_json: InvoiceDocumentSnapshot | string;
  generation_note?: string | null;
  generated_at: string;
  generated_by: string | null;
  is_active: boolean;
}

interface SendHistoryRow {
  id: string;
  invoice_id: string;
  invoice_document_id: string | null;
  sent_at: string;
  send_method: string | null;
  destination: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

function parseSnapshot(value: DocumentRow['snapshot_json']): InvoiceDocumentSnapshot {
  return typeof value === 'string'
    ? (JSON.parse(value) as InvoiceDocumentSnapshot)
    : value;
}

function mapDocument(row: DocumentRow): InvoiceDocumentEntity {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    versionNo: row.version_no,
    snapshot: parseSnapshot(row.snapshot_json),
    generationNote: row.generation_note ?? null,
    generatedAt: row.generated_at,
    generatedBy: row.generated_by,
    isActive: row.is_active,
  };
}

function mapSendHistory(row: SendHistoryRow): InvoiceSendHistoryEntity {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    invoiceDocumentId: row.invoice_document_id,
    sentAt: row.sent_at,
    sendMethod: row.send_method,
    destination: row.destination,
    note: row.note,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export class PgInvoiceDocumentRepository implements IInvoiceDocumentRepository {
  constructor(private readonly db: Queryable) {}

  async nextDocumentVersion(invoiceId: string): Promise<number> {
    const result = await this.db.query<{ next: string }>(
      `select coalesce(max(version_no), 0) + 1 as next
       from invoice_documents where invoice_id = $1`,
      [invoiceId],
    );
    return toNumber(result.rows[0]?.next, 1);
  }

  async saveDocument(document: InvoiceDocumentEntity, actorId?: string): Promise<void> {
    // 再発行時は旧版を削除せず、最新版だけを有効版にする。
    await this.db.query(
      `update invoice_documents set is_active = false
       where invoice_id = $1 and is_active`,
      [document.invoiceId],
    );
    await this.db.query(
      `insert into invoice_documents
         (id, invoice_id, version_no, snapshot_json, generation_note, generated_at, generated_by, is_active)
       values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8)`,
      [
        document.id,
        document.invoiceId,
        document.versionNo,
        JSON.stringify(document.snapshot),
        document.generationNote ?? null,
        document.generatedAt,
        actorId ?? document.generatedBy ?? null,
        document.isActive,
      ],
    );
  }

  async findDocumentById(id: string): Promise<InvoiceDocumentEntity | null> {
    const result = await this.db.query<DocumentRow>(
      `select * from invoice_documents where id = $1`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapDocument(row) : null;
  }

  async listDocuments(invoiceId: string): Promise<InvoiceDocumentEntity[]> {
    const result = await this.db.query<DocumentRow>(
      `select * from invoice_documents where invoice_id = $1
       order by version_no desc`,
      [invoiceId],
    );
    return result.rows.map(mapDocument);
  }

  async saveSendHistory(history: InvoiceSendHistoryEntity): Promise<void> {
    await this.db.query(
      `insert into invoice_send_history
         (id, invoice_id, invoice_document_id, sent_at, send_method, destination, note, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        history.id,
        history.invoiceId,
        history.invoiceDocumentId,
        history.sentAt,
        history.sendMethod,
        history.destination,
        history.note,
        history.createdBy,
      ],
    );
  }

  async listSendHistory(invoiceId: string): Promise<InvoiceSendHistoryEntity[]> {
    const result = await this.db.query<SendHistoryRow>(
      `select * from invoice_send_history where invoice_id = $1
       order by sent_at desc, created_at desc, id desc`,
      [invoiceId],
    );
    return result.rows.map(mapSendHistory);
  }

  async findSendHistoryById(id: string): Promise<InvoiceSendHistoryEntity | null> {
    const result = await this.db.query<SendHistoryRow>(
      `select * from invoice_send_history where id = $1`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapSendHistory(row) : null;
  }
}

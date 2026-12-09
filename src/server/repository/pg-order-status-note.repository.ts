import type { OrderStatusNoteEntity } from '../domain/entities/order-status-note.entity.js';
import type { IOrderStatusNoteRepository } from '../domain/repositories/order-status-note.repository.interface.js';
import type { Queryable } from './database.js';

interface NoteRow {
  id: string;
  sales_order_id: string;
  noted_on: string;
  content: string;
  tag: string | null;
  created_by: string | null;
  created_at: string;
}

function mapNote(row: NoteRow): OrderStatusNoteEntity {
  return {
    id: row.id,
    salesOrderId: row.sales_order_id,
    notedOn: row.noted_on,
    content: row.content,
    tag: row.tag,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export class PgOrderStatusNoteRepository implements IOrderStatusNoteRepository {
  constructor(private readonly db: Queryable) {}

  async listBySalesOrderId(salesOrderId: string): Promise<OrderStatusNoteEntity[]> {
    const result = await this.db.query<NoteRow>(
      `select id, sales_order_id, noted_on, content, tag, created_by, created_at
       from order_status_notes
       where sales_order_id = $1 and is_active
       order by noted_on asc, created_at asc`,
      [salesOrderId],
    );
    return result.rows.map(mapNote);
  }

  async findById(id: string): Promise<OrderStatusNoteEntity | null> {
    const result = await this.db.query<NoteRow>(
      `select id, sales_order_id, noted_on, content, tag, created_by, created_at
       from order_status_notes
       where id = $1 and is_active`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapNote(row) : null;
  }

  async create(
    note: { id: string; salesOrderId: string; notedOn: string; content: string; tag?:string|null },
    actorId?: string,
  ): Promise<OrderStatusNoteEntity> {
    const result = await this.db.query<NoteRow>(
      `insert into order_status_notes
        (id, sales_order_id, noted_on, content, tag, is_active, created_by, updated_by)
       values ($1,$2,$3,$4,$5,true,$6,$6)
       returning id, sales_order_id, noted_on, content, tag, created_by, created_at`,
      [note.id, note.salesOrderId, note.notedOn, note.content, note.tag ?? null, actorId ?? null],
    );
    return mapNote(result.rows[0]!);
  }

  async deactivate(id: string, actorId?: string): Promise<void> {
    await this.db.query(
      `update order_status_notes set is_active = false, updated_by = $2 where id = $1`,
      [id, actorId ?? null],
    );
  }
}

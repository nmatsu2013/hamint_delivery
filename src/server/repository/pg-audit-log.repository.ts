import type { AuditLogEntity } from '../domain/entities/audit-log.entity.js';
import type {
  AuditLogInput,
  AuditLogListParams,
  IAuditLogRepository,
} from '../domain/repositories/audit-log.repository.interface.js';
import { toNumber, type Queryable } from './database.js';

interface AuditLogRow {
  id: string;
  table_name: string;
  record_id: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  user_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export class PgAuditLogRepository implements IAuditLogRepository {
  constructor(private readonly db: Queryable) {}

  async list(
    params: AuditLogListParams,
  ): Promise<{ items: AuditLogEntity[]; total: number }> {
    const values: unknown[] = [];
    const conditions: string[] = ['true'];
    if (params.tableName) {
      values.push(params.tableName);
      conditions.push(`table_name = $${values.length}`);
    }
    if (params.recordId) {
      values.push(params.recordId);
      conditions.push(`record_id = $${values.length}`);
    }
    values.push(params.limit, params.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;

    const result = await this.db.query<AuditLogRow & { total_count: string }>(
      `select *, count(*) over() as total_count
       from audit_logs
       where ${conditions.join(' and ')}
       order by created_at desc
       limit $${limitIndex} offset $${offsetIndex}`,
      values,
    );

    const items = result.rows.map((row) => ({
      id: row.id,
      tableName: row.table_name,
      recordId: row.record_id,
      action: row.action,
      userId: row.user_id,
      oldData: row.old_data,
      newData: row.new_data,
      createdAt: row.created_at,
    }));
    return { items, total: toNumber(result.rows[0]?.total_count) };
  }

  async save(entry: AuditLogInput, actorId?: string): Promise<void> {
    await this.db.query(
      `insert into audit_logs (table_name, record_id, action, user_id, new_data)
       values ($1, $2, $3, $4, $5::jsonb)`,
      [
        entry.tableName,
        entry.recordId,
        entry.action,
        actorId ?? null,
        entry.newData ? JSON.stringify(entry.newData) : null,
      ],
    );
  }
}

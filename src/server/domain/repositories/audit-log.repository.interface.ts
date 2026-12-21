import type { AuditLogEntity } from '../entities/audit-log.entity.js';

export interface AuditLogListParams {
  tableName?: string;
  recordId?: string;
  limit: number;
  offset: number;
}

export interface AuditLogInput {
  tableName: string;
  recordId: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  newData?: Record<string, unknown> | null;
}

export interface IAuditLogRepository {
  list(params: AuditLogListParams): Promise<{ items: AuditLogEntity[]; total: number }>;
  save(entry: AuditLogInput, actorId?: string): Promise<void>;
}

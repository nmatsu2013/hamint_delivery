import type { Pool, QueryResultRow } from 'pg';
import { ValidationError } from '../domain/errors/domain.error.js';

const BUSINESS_TABLES = [
  'customers',
  'customer_addresses',
  'customer_name_aliases',
  'customer_discount_rates',
  'doctors',
  'suppliers',
  'supplier_contacts',
  'products',
  'supplier_prices',
  'customer_prices',
  'import_fees',
  'sales_orders',
  'sales_order_lines',
  'purchase_orders',
  'purchase_order_lines',
  'invoices',
  'invoice_lines',
  'payments',
  'invoice_payment_status_history',
  'import_applications',
  'import_documents',
  'shipments',
  'shipment_lines',
  'delivery_schedules',
  'lots',
  'lot_movements',
  'quotations',
  'quotation_lines',
  'order_status_notes',
  'payment_import_batches',
  'payment_import_rows',
  'todo_tasks',
  'customs_brokers',
  'import_fee_types',
  'import_application_types',
  'option_values',
] as const;

const BUSINESS_TABLE_SET = new Set<string>(BUSINESS_TABLES);
const FORBIDDEN_SQL = /\b(insert|update|delete|merge|truncate|alter|drop|create|replace|grant|revoke|comment|copy|call|do|execute|prepare|deallocate|vacuum|analyze|refresh|reindex|cluster|lock|set|reset|show|listen|notify|unlisten)\b/i;
const FORBIDDEN_OBJECT = /\b(pg_catalog|information_schema|pg_[a-z0-9_]*|app_users|audit_logs|ai_order_sessions|ai_order_events|ai_order_daily_counts|sales_order_idempotency)\b/i;
const MAX_ROWS = 100;
const MAX_RESULT_BYTES = 80_000;

export interface AiBusinessQueryInput {
  sql: string;
  params?: Array<string | number | boolean | null>;
}

export class AiBusinessDataService {
  constructor(private readonly pool: Pool) {}

  async inspectSchema(table?: string): Promise<{ tables: Array<{ name: string; columns: Array<{ name: string; type: string; nullable: boolean }> }> }> {
    const requested = table?.trim().toLowerCase();
    if (requested && !BUSINESS_TABLE_SET.has(requested)) {
      throw new ValidationError('指定された業務テーブルは参照できません');
    }
    if (!requested) {
      return { tables: BUSINESS_TABLES.map((name) => ({ name, columns: [] })) };
    }
    const names = requested ? [requested] : [...BUSINESS_TABLES];
    const result = await this.pool.query<{ table_name: string; column_name: string; data_type: string; is_nullable: string }>(`
      select table_name, column_name, data_type, is_nullable
      from information_schema.columns
      where table_schema='public' and table_name = any($1::text[])
      order by table_name, ordinal_position
    `, [names]);
    const byName = new Map<string, Array<{ name: string; type: string; nullable: boolean }>>();
    for (const row of result.rows) {
      const columns = byName.get(row.table_name) ?? [];
      columns.push({ name: row.column_name, type: row.data_type, nullable: row.is_nullable === 'YES' });
      byName.set(row.table_name, columns);
    }
    return { tables: names.filter((name) => byName.has(name)).map((name) => ({ name, columns: byName.get(name) ?? [] })) };
  }

  async query(input: AiBusinessQueryInput): Promise<{ columns: string[]; rows: QueryResultRow[]; rowCount: number; truncated: boolean }> {
    const sql = validateReadOnlySql(input.sql);
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query('set transaction read only');
      await client.query(`set local statement_timeout = '5000ms'`);
      const result = await client.query<QueryResultRow>(`select * from (${sql}) as ai_business_query limit ${MAX_ROWS + 1}`, input.params ?? []);
      await client.query('rollback');
      const truncatedByRows = result.rows.length > MAX_ROWS;
      const rows = fitRowsToByteLimit(result.rows.slice(0, MAX_ROWS));
      return {
        columns: result.fields.map((field) => field.name),
        rows,
        rowCount: rows.length,
        truncated: truncatedByRows || rows.length < Math.min(result.rows.length, MAX_ROWS),
      };
    } catch (error) {
      try { await client.query('rollback'); } catch { /* connection cleanup only */ }
      if (error instanceof ValidationError) throw error;
      throw new ValidationError('業務データの検索に失敗しました。条件または列名を確認してください');
    } finally {
      client.release();
    }
  }
}

function validateReadOnlySql(raw: string): string {
  const sql = raw.trim().replace(/;+\s*$/, '');
  if (!/^(select|with)\b/i.test(sql)) {
    throw new ValidationError('AIのDB操作は読み取り専用SELECTに限定されています');
  }
  if (sql.includes(';') || /--|\/\*/.test(sql)) {
    throw new ValidationError('複数SQLまたはコメントは使用できません');
  }
  if (FORBIDDEN_SQL.test(sql) || FORBIDDEN_OBJECT.test(sql)) {
    throw new ValidationError('許可されていないDB操作またはテーブルが含まれています');
  }
  const ctes = new Set<string>();
  for (const match of sql.matchAll(/(?:\bwith|,)\s*"?([a-z_][a-z0-9_]*)"?\s+as\s*\(/gi)) {
    ctes.add(match[1].toLowerCase());
  }
  for (const match of sql.matchAll(/\b(?:from|join)\s+(?:only\s+)?(?:(?:"?public"?)\s*\.\s*)?"?([a-z_][a-z0-9_]*)"?/gi)) {
    const name = match[1].toLowerCase();
    if (!BUSINESS_TABLE_SET.has(name) && !ctes.has(name)) {
      throw new ValidationError(`参照できないテーブルです: ${name}`);
    }
  }
  return sql;
}

function fitRowsToByteLimit(rows: QueryResultRow[]): QueryResultRow[] {
  const fitted: QueryResultRow[] = [];
  for (const row of rows) {
    const next = [...fitted, row];
    if (Buffer.byteLength(JSON.stringify(next), 'utf8') > MAX_RESULT_BYTES) break;
    fitted.push(row);
  }
  return fitted;
}

export { BUSINESS_TABLES, validateReadOnlySql };

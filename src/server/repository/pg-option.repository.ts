import type { OptionListKey, OptionValueEntity } from '../domain/entities/option.entity.js';
import type { IOptionRepository } from '../domain/repositories/option.repository.interface.js';
import { toNumber, type Queryable } from './database.js';

interface OptionValueRow {
  id: string;
  list_key: string;
  value: string;
  sort_order: number | string;
  note: string | null;
  code: string | null;
  state_kind: 'progress' | 'irregular' | 'done' | null;
  is_active: boolean;
}

function mapOption(row: OptionValueRow): OptionValueEntity {
  return {
    id: row.id,
    listKey: row.list_key as OptionListKey,
    value: row.value,
    sortOrder: toNumber(row.sort_order),
    note: row.note,
    code: row.code,
    stateKind: row.state_kind,
    isActive: row.is_active,
  };
}

export class PgOptionRepository implements IOptionRepository {
  constructor(private readonly db: Queryable) {}

  async listByKey(listKey: OptionListKey): Promise<OptionValueEntity[]> {
    const result = await this.db.query<OptionValueRow>(
      `select id, list_key, value, sort_order, note, code, state_kind, is_active
       from option_values
       where list_key = $1 and is_active
       order by sort_order asc, value asc`,
      [listKey],
    );
    return result.rows.map(mapOption);
  }

  async listAll(): Promise<OptionValueEntity[]> {
    const result = await this.db.query<OptionValueRow>(
      `select id, list_key, value, sort_order, note, code, state_kind, is_active
       from option_values
       where is_active
       order by list_key asc, sort_order asc, value asc`,
    );
    return result.rows.map(mapOption);
  }

  async exists(listKey: OptionListKey, value: string): Promise<boolean> {
    const result = await this.db.query<{ found: boolean }>(
      `select exists (
         select 1 from option_values where list_key = $1 and value = $2 and is_active
       ) as found`,
      [listKey, value],
    );
    return Boolean(result.rows[0]?.found);
  }

  async findById(id: string): Promise<OptionValueEntity | null> {
    const result = await this.db.query<OptionValueRow>('select * from option_values where id = $1', [id]);
    return result.rows[0] ? mapOption(result.rows[0]) : null;
  }

  async findByValue(listKey: OptionListKey, value: string): Promise<OptionValueEntity | null> {
    const result = await this.db.query<OptionValueRow>(
      'select * from option_values where list_key = $1 and value = $2 and is_active', [listKey, value],
    );
    return result.rows[0] ? mapOption(result.rows[0]) : null;
  }

  async create(option: OptionValueEntity, actorId?: string): Promise<void> {
    await this.db.query(
      `insert into option_values (id,list_key,value,sort_order,note,code,state_kind,is_active,created_by,updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,true,$8,$8)`,
      [option.id,option.listKey,option.value,option.sortOrder,option.note,option.code,option.stateKind,actorId ?? null],
    );
  }

  async update(id: string, input: { value?: string; sortOrder?: number; isActive?: boolean }, actorId?: string): Promise<void> {
    await this.db.query(
      `update option_values set value=coalesce($2,value), sort_order=coalesce($3,sort_order),
       is_active=coalesce($4,is_active), updated_by=$5 where id=$1`,
      [id,input.value ?? null,input.sortOrder ?? null,input.isActive ?? null,actorId ?? null],
    );
  }
}

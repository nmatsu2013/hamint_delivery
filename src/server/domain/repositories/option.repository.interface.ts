import type { OptionListKey, OptionValueEntity } from '../entities/option.entity.js';

export interface IOptionRepository {
  /** is_active = true のみ、sort_order, value 順 */
  listByKey(listKey: OptionListKey): Promise<OptionValueEntity[]>;
  listAll(): Promise<OptionValueEntity[]>;
  exists(listKey: OptionListKey, value: string): Promise<boolean>;
  findById(id: string): Promise<OptionValueEntity | null>;
  findByValue(listKey: OptionListKey, value: string): Promise<OptionValueEntity | null>;
  create(option: OptionValueEntity, actorId?: string): Promise<void>;
  update(id: string, input: { value?: string; sortOrder?: number; isActive?: boolean }, actorId?: string): Promise<void>;
}

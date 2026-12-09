import { randomUUID } from 'node:crypto';
import { BusinessRuleViolationError, ValidationError } from '../domain/errors/domain.error.js';
import type { Actor } from '../domain/entities/actor.entity.js';
import {
  isOptionListKey,
  type OptionValueEntity,
} from '../domain/entities/option.entity.js';
import type { IUnitOfWork } from '../domain/repositories/unit-of-work.interface.js';

export class OptionService {
  constructor(private readonly uow: IUnitOfWork) {}

  /** 選択肢の一覧。listKey を指定するとその一覧だけを返す。 */
  async list(listKey?: string): Promise<{ items: OptionValueEntity[] }> {
    const key = listKey?.trim();
    if (key) {
      if (!isOptionListKey(key)) {
        throw new ValidationError(`選択肢の種類が不正です: ${key}`, { listKey: key });
      }
      return { items: await this.uow.repos.options.listByKey(key) };
    }
    return { items: await this.uow.repos.options.listAll() };
  }

  async create(input: { listKey:string; value:string; stateKind?:'progress'|'irregular' }, actor:Actor) {
    if (!isOptionListKey(input.listKey)) {
      throw new ValidationError('追加できない選択肢の種類です');
    }
    const listKey = input.listKey;
    if (!(['mhlw_status','customs_status','note_tag'] as string[]).includes(listKey)) {
      throw new ValidationError('追加できない選択肢の種類です');
    }
    const value = input.value.trim();
    if (!value) throw new ValidationError('選択肢名を入力してください');
    if (input.listKey !== 'note_tag' && !input.stateKind) throw new ValidationError('状態の種類を選んでください');
    return this.uow.run(async (repos) => {
      const existing = await repos.options.listByKey(listKey);
      const option:OptionValueEntity = { id:randomUUID(), listKey, value,
        sortOrder:Math.max(0,...existing.map((item)=>item.sortOrder))+1, note:null, code:null,
        stateKind:input.stateKind ?? null, isActive:true };
      await repos.options.create(option, actor.id);
      return option;
    }, actor);
  }

  async update(id:string, input:{value?:string;sortOrder?:number;isActive?:boolean}, actor:Actor) {
    return this.uow.run(async (repos) => {
      const option = await repos.options.findById(id);
      if (!option) throw new ValidationError('選択肢が見つかりません');
      if (option.code && input.isActive === false) {
        throw new BusinessRuleViolationError('初期状態は無効化できません');
      }
      await repos.options.update(id, input, actor.id);
      return (await repos.options.findById(id))!;
    }, actor);
  }
}

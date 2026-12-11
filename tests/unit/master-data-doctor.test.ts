import { describe, expect, it, vi } from 'vitest';
import type { Actor } from '../../src/server/domain/entities/actor.entity.js';
import type {
  IUnitOfWork,
  RepositoryContext,
} from '../../src/server/domain/repositories/unit-of-work.interface.js';
import { MasterDataService } from '../../src/server/service/master-data.service.js';

const actor: Actor = {
  id: '55555555-5555-4555-8555-555555555555',
  userId: 'admin',
  role: 'admin',
};

describe('MasterDataService doctor registration', () => {
  it('顧客に担当医師がいる場合は2人目を登録できない', async () => {
    const createDoctor = vi.fn();
    const repos = {
      customers: {
        findById: vi.fn().mockResolvedValue({ id: 'customer-1' }),
        listDoctors: vi.fn().mockResolvedValue([{ id: 'doctor-1' }]),
        createDoctor,
      },
    } as unknown as RepositoryContext;
    const uow: IUnitOfWork = {
      repos,
      run: async (work) => work(repos),
    };
    const service = new MasterDataService(uow);

    await expect(service.createDoctor(
      'customer-1',
      { displayName: '既存とは別の医師', effectiveFrom: '2026-12-11' },
      actor,
    )).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      message: '担当医師は顧客ごとに1名だけ登録できます',
    });
    expect(createDoctor).not.toHaveBeenCalled();
  });
});

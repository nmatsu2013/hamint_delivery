import { describe, expect, it, vi } from 'vitest';
import { normalizeOptionValue } from '../../src/server/service/service-support';
import { ValidationError } from '../../src/server/domain/errors/domain.error';
import type { RepositoryContext } from '../../src/server/domain/repositories/unit-of-work.interface';

function makeRepos(validValues: string[]): RepositoryContext {
  return {
    options: {
      exists: vi.fn(async (_listKey, value: string) => validValues.includes(value)),
    },
  } as unknown as RepositoryContext;
}

describe('normalizeOptionValue', () => {
  it('undefined は undefined を返す', async () => {
    const repos = makeRepos(['DHL']);
    await expect(normalizeOptionValue(repos, 'carrier', undefined, '輸送業者')).resolves.toBeUndefined();
  });

  it('空文字・空白・「-」は null を返す', async () => {
    const repos = makeRepos(['DHL']);
    await expect(normalizeOptionValue(repos, 'carrier', '', '輸送業者')).resolves.toBeNull();
    await expect(normalizeOptionValue(repos, 'carrier', '   ', '輸送業者')).resolves.toBeNull();
    await expect(normalizeOptionValue(repos, 'carrier', '-', '輸送業者')).resolves.toBeNull();
  });

  it('前後の空白を除いて検証する', async () => {
    const repos = makeRepos(['DHL']);
    await expect(normalizeOptionValue(repos, 'carrier', '  DHL  ', '輸送業者')).resolves.toBe('DHL');
  });

  it('選択肢に存在しない値は ValidationError を投げる', async () => {
    const repos = makeRepos(['DHL']);
    await expect(
      normalizeOptionValue(repos, 'carrier', 'NOT_EXISTS', '輸送業者'),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

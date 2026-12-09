import { describe, expect, it } from 'vitest';
import { parseCsv, required } from '../../src/frontend/lib/csv';

describe('CSV utility', () => {
  it('ダブルクォート・カンマ・BOMを解釈する', () => {
    expect(parseCsv('\uFEFFid,name\r\n1,"A, ""clinic"""\r\n')).toEqual([
      { id: '1', name: 'A, "clinic"' },
    ]);
  });

  it('必須列が空なら行番号付きで拒否する', () => {
    expect(() => required({ id: '' }, 'id', 3)).toThrow('3行目');
  });
});

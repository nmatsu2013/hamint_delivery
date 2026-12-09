import { describe, expect, it } from 'vitest';
import { normalizeName } from '../../src/server/domain/entities/name-normalizer.js';

describe('normalizeName', () => {
  it.each([
    ['Sakura Biyou Clinic', 'SAKURABIYOUCLINIC'],
    ['SAKURA BIYOU CLINIC', 'SAKURABIYOUCLINIC'],
    ['医療法人社団　さくら会', 'サクラ会'],
    ['株式会社さくら', 'サクラ'],
    ['（株）サクラ', 'サクラ'],
    ['一般社団法人・青空', '青空'],
    ['ＡＢＣ－ＣＬＩＮＩＣ', 'ABCCLINIC'],
    ['あいうえお', 'アイウエオ'],
    ['SAKURA CO.,LTD', 'SAKURA'],
    ['"Sakura" (Tokyo)', 'SAKURATOKYO'],
    ['カ）ハミント', 'ハミント'],
  ])('%s', (input, expected) => expect(normalizeName(input)).toBe(expected));
});

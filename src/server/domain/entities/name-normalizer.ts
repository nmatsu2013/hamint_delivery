const REMOVABLE_WORDS = [
  '医療法人社団', '一般社団法人', '株式会社', '医療法人', 'CO.,LTD', 'INC', 'LLC',
  '(株)', '（株）', 'カ）', 'カ)', 'イ）', 'イ)', 'イリョウホウジン',
];

function hiraganaToKatakana(value: string): string {
  return value.replace(/[ぁ-ゖ]/g, (character) =>
    String.fromCharCode(character.charCodeAt(0) + 0x60),
  );
}

export function normalizeName(input: string): string {
  const fallback = input.normalize('NFKC').toUpperCase();
  let normalized = hiraganaToKatakana(fallback);
  for (const word of REMOVABLE_WORDS) {
    normalized = normalized.split(word).join('');
  }
  normalized = normalized.replace(/[\s・.,\-‐()（）「」'\"]/g, '');
  return normalized || fallback;
}

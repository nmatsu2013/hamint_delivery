/**
 * 部分更新（PATCH）用の SET 句を組み立てる。
 * - 入力のキーは列名の対応表（columns）にあるものだけを使い、キー名を SQL に直接埋め込まない。
 * - undefined の値は SET に含めない（変更しない）。null は空にする。
 */
export function buildPartialUpdate(
  input: object,
  columns: Readonly<Record<string, string>>,
  startIndex: number,
): { sets: string[]; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [];
  const source = input as Record<string, unknown>;
  for (const [key, column] of Object.entries(columns)) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const value = source[key];
    if (value === undefined) continue;
    values.push(value);
    sets.push(`${column} = $${startIndex + values.length - 1}`);
  }
  return { sets, values };
}

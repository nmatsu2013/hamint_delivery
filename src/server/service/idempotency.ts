import { createHash } from 'node:crypto';

/**
 * キー順を固定したJSON文字列。同じ内容の再送で同じハッシュになるようにする。
 * undefinedのプロパティは無視する。
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${entries.join(',')}}`;
}

/** 登録payloadのSHA-256（Idempotency-Keyの内容一致判定に使う）。 */
export function hashIdempotencyPayload(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

/** PostgreSQLのunique制約違反（23505）かどうか。 */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === '23505'
  );
}

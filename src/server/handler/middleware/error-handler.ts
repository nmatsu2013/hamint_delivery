import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { DomainError } from '../../domain/errors/domain.error.js';

const STATUS_BY_CODE: Record<string, ContentfulStatusCode> = {
  NOT_FOUND: 404,
  TABLE_NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  BUSINESS_RULE_VIOLATION: 409,
  FORBIDDEN: 403,
  UNAUTHORIZED: 401,
  INTERNAL_ERROR: 500,
  // AI受注登録
  FEATURE_DISABLED: 404,
  AI_SESSION_NOT_FOUND: 404,
  AI_SESSION_REVISION_CONFLICT: 409,
  AI_REQUEST_IN_PROGRESS: 409,
  AI_USER_LIMIT_EXCEEDED: 429,
  AI_GLOBAL_LIMIT_EXCEEDED: 429,
  AI_UPSTREAM_ERROR: 502,
  AI_TIMEOUT: 504,
  IDEMPOTENCY_KEY_REUSED: 409,
  // 顧客・医師の入力履歴
  INVALID_PERIOD: 400,
  HISTORY_NOT_FOUND: 404,
  PERIOD_OVERLAP: 409,
  CURRENT_HISTORY_REQUIRED: 409,
  CONCURRENT_UPDATE: 409,
};

export function handleError(error: Error, c: Context): Response {
  if (error instanceof DomainError) {
    const status = STATUS_BY_CODE[error.code] ?? 400;
    if (error.code === 'AI_REQUEST_IN_PROGRESS') {
      c.header('Retry-After', '1');
    }
    const body: Record<string, unknown> = {
      error: {
        code: error.code,
        message: error.message,
      },
    };
    if ('details' in error && error.details) {
      (body.error as Record<string, unknown>).details = error.details;
    }
    return c.json(body, status);
  }

  console.error('[unhandled error]', error);
  const development = process.env.NODE_ENV !== 'production';
  return c.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'サーバー内部でエラーが発生しました',
        ...(development
          ? {
              details: {
                message: error.message,
                hint: 'DB接続・マイグレーション適用状況を確認してください（npm run db:migrate）',
              },
            }
          : {}),
      },
    },
    500,
  );
}

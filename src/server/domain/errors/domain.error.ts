/**
 * ドメインエラー。
 * HTTP ステータスへの変換は handler 層のエラーハンドラだけが行う。
 */
export class DomainError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id: string) {
    super(`${entity} with id ${id} not found`, 'NOT_FOUND');
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, public readonly details?: Record<string, unknown>) {
    super(message, 'VALIDATION_ERROR');
  }
}

export class TableNotFoundError extends DomainError {
  constructor(tableName: string) {
    super(`参照できないテーブルです: ${tableName}`, 'TABLE_NOT_FOUND');
    this.name = 'TableNotFoundError';
  }
}

export class InternalError extends DomainError {
  constructor(message = 'サーバー内部でエラーが発生しました') {
    super(message, 'INTERNAL_ERROR');
    this.name = 'InternalError';
  }
}

export class BusinessRuleViolationError extends DomainError {
  constructor(message: string) {
    super(message, 'BUSINESS_RULE_VIOLATION');
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = 'Unauthorized') {
    super(message, 'UNAUTHORIZED');
  }
}
export class ForbiddenError extends DomainError {
  constructor(message='この操作を行う権限がありません'){super(message,'FORBIDDEN');}
}

// ---- 顧客・医師の入力履歴 ----
export class InvalidPeriodError extends DomainError {
  constructor(message = '適用終了日は適用開始日以降を指定してください') {
    super(message, 'INVALID_PERIOD');
  }
}

export class HistoryNotFoundError extends DomainError {
  constructor(message = '対象の履歴が見つかりません') {
    super(message, 'HISTORY_NOT_FOUND');
  }
}

export class PeriodOverlapError extends DomainError {
  constructor(message = '有効期間が重複しています') {
    super(message, 'PERIOD_OVERLAP');
  }
}

export class CurrentHistoryRequiredError extends DomainError {
  constructor(message = '適用中の情報は削除できません。先に新しい履歴を登録してください') {
    super(message, 'CURRENT_HISTORY_REQUIRED');
  }
}

export class ConcurrentUpdateError extends DomainError {
  constructor(message = '他の利用者が先に更新しました。再読み込みしてください') {
    super(message, 'CONCURRENT_UPDATE');
  }
}

// ---- AI受注登録 ----

export class AiFeatureDisabledError extends DomainError {
  constructor() {
    super('AI受注機能は現在利用できません', 'FEATURE_DISABLED');
    this.name = 'AiFeatureDisabledError';
  }
}

export class AiSessionNotFoundError extends DomainError {
  constructor() {
    super('AIの会話が見つかりません。新しい会話を開始してください。', 'AI_SESSION_NOT_FOUND');
    this.name = 'AiSessionNotFoundError';
  }
}

export class AiSessionRevisionConflictError extends DomainError {
  constructor() {
    super('別の画面で会話が更新されました。再読み込みします。', 'AI_SESSION_REVISION_CONFLICT');
    this.name = 'AiSessionRevisionConflictError';
  }
}

export class AiLimitExceededError extends DomainError {
  constructor(scope: 'user' | 'global') {
    super(
      '本日のAI利用上限に達しました。',
      scope === 'user' ? 'AI_USER_LIMIT_EXCEEDED' : 'AI_GLOBAL_LIMIT_EXCEEDED',
    );
    this.name = 'AiLimitExceededError';
  }
}

export class AiRequestInProgressError extends DomainError {
  constructor() {
    super('同じリクエストを処理中です。少し待ってから再試行してください。', 'AI_REQUEST_IN_PROGRESS');
    this.name = 'AiRequestInProgressError';
  }
}

export class AiUpstreamError extends DomainError {
  constructor(message = 'AIに接続できませんでした。時間をおいて再試行してください。') {
    super(message, 'AI_UPSTREAM_ERROR');
    this.name = 'AiUpstreamError';
  }
}

export class AiTimeoutError extends DomainError {
  constructor() {
    super('AIに接続できませんでした。時間をおいて再試行してください。', 'AI_TIMEOUT');
    this.name = 'AiTimeoutError';
  }
}

export class IdempotencyKeyReusedError extends DomainError {
  constructor() {
    super('同じIdempotency-Keyが異なる内容で使用されています', 'IDEMPOTENCY_KEY_REUSED');
    this.name = 'IdempotencyKeyReusedError';
  }
}


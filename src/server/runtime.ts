import { loadEnv } from './config/env.js';
import { DeepSeekAiOrderClient } from './adapter/deepseek-ai-order.client.js';
import { createApp } from './handler/app.js';
import { PgDatabase } from './repository/database.js';
import { DynamoAiSessionRepository } from './repository/dynamo-ai-session.repository.js';
import { PgAiSessionRepository } from './repository/pg-ai-session.repository.js';
import { PgUnitOfWork } from './repository/pg-unit-of-work.js';
import { AiOrderService } from './service/ai-order.service.js';
import { AiBusinessDataService } from './service/ai-business-data.service.js';
import { createServices } from './service/services.js';

const env = loadEnv();
const database = new PgDatabase(env.DATABASE_URL);
const uow = new PgUnitOfWork(database);
const services = createServices(uow);

/**
 * SupabaseのSession pooler（5432）は接続数が限られるため、AIセッションは
 * Transaction pooler（6543）へ分離してlogin/業務APIの接続を圧迫しないようにする。
 * Supabase以外のURLはそのまま使う。
 */
function toAiSessionDatabaseUrl(databaseUrl: string): string {
  try {
    const url = new URL(databaseUrl);
    if (url.hostname.endsWith('.pooler.supabase.com') && (!url.port || url.port === '5432')) {
      url.port = '6543';
    }
    return url.toString();
  } catch {
    return databaseUrl;
  }
}

if (env.AI_ORDER_ENABLED) {
  const { DEEPSEEK_API_KEY, DEEPSEEK_MODEL } = env;
  if (!DEEPSEEK_API_KEY || !DEEPSEEK_MODEL) {
    // EnvSchemaで必須検証済みだが、TypeScriptの絞り込みのため再確認する。
    throw new Error('AI_ORDER_ENABLED=true の場合はDeepSeekの設定が必須です');
  }

  // 既定は詳細設計どおりDynamoDB。IAM権限がない環境ではAI_SESSION_STORE=postgresを指定する。
  const sessionRepository =
    env.AI_SESSION_STORE === 'postgres'
      ? new PgAiSessionRepository(new PgDatabase(toAiSessionDatabaseUrl(env.DATABASE_URL)).pool)
      : (() => {
          const { AWS_REGION, DYNAMODB_TABLE_NAME } = env;
          if (!AWS_REGION || !DYNAMODB_TABLE_NAME) {
            throw new Error('AI_SESSION_STORE=dynamodb の場合はAWS設定が必須です');
          }
          return DynamoAiSessionRepository.fromEnv(DYNAMODB_TABLE_NAME, AWS_REGION);
        })();

  services.aiOrder = new AiOrderService(
    new DeepSeekAiOrderClient({
      apiKey: DEEPSEEK_API_KEY,
      model: DEEPSEEK_MODEL,
      baseUrl: env.DEEPSEEK_BASE_URL,
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
    }),
    sessionRepository,
    {
      userDailyLimit: env.USER_DAILY_LIMIT,
      globalDailyLimit: env.GLOBAL_DAILY_LIMIT,
      sessionTtlSeconds: env.AI_SESSION_TTL_SECONDS,
      maxSteps: env.AI_MAX_STEPS,
    },
  );
  services.aiBusinessData = new AiBusinessDataService(database.pool);
}

const app = createApp(services, env);

export { app, database, env };


import 'dotenv/config';
import { z } from 'zod';

/** 空文字（.env.exampleの未設定行やVercelの空変数）をundefinedとして扱う。 */
const optionalText = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    CORS_ORIGIN: z.string().default('*'),
    LOGIN_USER_ID: z.string().min(1).default('hamint_user'),
    LOGIN_PASSWORD: z.string().min(1).default('hamint_password'),
    BUSINESS_DATE: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal('')),

    // ---- AI受注登録（AI_ORDER_ENABLED=true のときだけ必須検証する） ----
    AI_ORDER_ENABLED: z.preprocess(
      (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
      z.enum(['true', 'false']).default('false'),
    ).transform((value) => value === 'true'),
    AWS_REGION: optionalText,
    DYNAMODB_TABLE_NAME: optionalText,
    DEEPSEEK_API_KEY: optionalText,
    DEEPSEEK_MODEL: optionalText,
    DEEPSEEK_BASE_URL: z
      .preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
        z.string().url().default('https://api.deepseek.com'),
      ),
    USER_DAILY_LIMIT: z.coerce.number().int().positive().default(20),
    GLOBAL_DAILY_LIMIT: z.coerce.number().int().positive().default(1000),
    AI_SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(86_400),
    AI_MAX_STEPS: z.coerce.number().int().positive().max(50).default(12),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
    /**
     * AIセッションの保存先。DynamoDBのIAM権限がない環境ではpostgresを指定する。
     * 既定は詳細設計どおりdynamodb。
     */
    AI_SESSION_STORE: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.enum(['dynamodb', 'postgres']).default('dynamodb'),
    ),
  })
  .superRefine((value, ctx) => {
    if (!value.AI_ORDER_ENABLED) {
      return;
    }
    const required: Array<[string, string | undefined]> = [
      ['DEEPSEEK_API_KEY', value.DEEPSEEK_API_KEY],
      ['DEEPSEEK_MODEL', value.DEEPSEEK_MODEL],
    ];
    if (value.AI_SESSION_STORE === 'dynamodb') {
      required.push(
        ['AWS_REGION', value.AWS_REGION],
        ['DYNAMODB_TABLE_NAME', value.DYNAMODB_TABLE_NAME],
      );
    }
    for (const [key, current] of required) {
      if (!current) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `AI_ORDER_ENABLED=true の場合は ${key} が必須です`,
        });
      }
    }
  });

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

export function loadEnv(): Env {
  if (cached) {
    return cached;
  }
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.flatten().fieldErrors;
    throw new Error(`環境変数の設定が不正です: ${JSON.stringify(details)}`);
  }
  cached = parsed.data;
  return cached;
}

export function resetEnvForTest(): void {
  cached = null;
}


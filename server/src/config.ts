import { z } from 'zod';

const booleanish = z
  .string()
  .transform((v) => ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  MYSQL_HOST: z.string().min(1).default('127.0.0.1'),
  MYSQL_PORT: z.coerce.number().int().default(3306),
  MYSQL_USER: z.string().min(1).default('root'),
  MYSQL_PASSWORD: z.string().default(''),
  MYSQL_DATABASE: z.string().min(1).default('carz_lease'),
  MYSQL_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(10),

  GOV_API_BASE_URL: z.string().url().default('http://127.0.0.1:3000/mock-gov'),
  GOV_TIMEOUT_MS: z.coerce.number().int().min(100).default(2500),
  GOV_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  GOV_TOTAL_DEADLINE_MS: z.coerce.number().int().min(500).default(6000),
  GOV_BREAKER_FAILURE_THRESHOLD: z.coerce.number().int().min(1).default(5),
  GOV_BREAKER_OPEN_MS: z.coerce.number().int().min(1000).default(30_000),
  GOV_MOCK_MODE: z.enum(['scenario', 'random']).default('scenario'),

  CRYPTO_PRIVATE_KEY_PKCS8: z.string().default(''),
  DATA_ENCRYPTION_KEY: z.string().default(''),
  DATA_INDEX_HMAC_KEY: z.string().default(''),

  RATE_LIMIT_WRITE_PER_MINUTE: z.coerce.number().int().min(1).default(10),
  RATE_LIMIT_READ_PER_MINUTE: z.coerce.number().int().min(1).default(120),

  DEV_CORS_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  ENABLE_API_DOCS: booleanish.optional(),
});

function loadConfig() {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }

  const env = parsed.data;
  const isProduction = env.NODE_ENV === 'production';

  if (isProduction) {
    const missing: string[] = [];
    if (!env.CRYPTO_PRIVATE_KEY_PKCS8) missing.push('CRYPTO_PRIVATE_KEY_PKCS8');
    if (!env.DATA_ENCRYPTION_KEY) missing.push('DATA_ENCRYPTION_KEY');
    if (!env.DATA_INDEX_HMAC_KEY) missing.push('DATA_INDEX_HMAC_KEY');
    if (missing.length > 0) {
      throw new Error(
        `Refusing to start in production without: ${missing.join(', ')}.\n` +
          'Ephemeral keys would mean every restart silently orphans previously ' +
          'encrypted rows. Generate them with `npm run keygen --workspace @carz/server`.',
      );
    }
  }

  return {
    ...env,
    isProduction,
    isTest: env.NODE_ENV === 'test',
    devCorsOrigins: env.DEV_CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    apiDocsEnabled: env.ENABLE_API_DOCS ?? !isProduction,
    version: '1.0.0',
  };
}

export type AppConfig = ReturnType<typeof loadConfig>;

export const config: AppConfig = loadConfig();

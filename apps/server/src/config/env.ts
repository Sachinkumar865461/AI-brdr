import 'dotenv/config';
import { z } from 'zod';

const optionalSecret = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional(),
);

export const LogLevelSchema = z.enum(['debug', 'info', 'warn', 'error']);
export type LogLevel = z.infer<typeof LogLevelSchema>;

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  // 0 asks the OS for an ephemeral port, which is useful in tests.
  PORT: z.coerce.number().int().min(0).max(65535).default(3001),
  DATABASE_PATH: z.string().trim().min(1).default('data/ai-brdr.db'),
  CORS_ORIGINS: z
    .string()
    .trim()
    .default('http://localhost:5173,http://127.0.0.1:5173')
    .transform((raw) =>
      raw
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .refine((origins) => origins.length > 0, 'CORS_ORIGINS must contain at least one origin')
    .refine((origins) => origins.every((origin) => origin !== '*'), 'Wildcard CORS origin is not allowed'),
  LOG_LEVEL: LogLevelSchema.default('info'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(10000),
  SERVICE_VERSION: z.string().trim().min(1).default('0.1.0'),
  OPENAI_API_KEY: optionalSecret,
  // Both default models are deprecated by OpenAI in early 2027; keep them env-configurable.
  OPENAI_STT_MODEL: z.string().trim().min(1).default('gpt-4o-mini-transcribe'),
  OPENAI_TTS_MODEL: z.string().trim().min(1).default('gpt-4o-mini-tts'),
  OPENAI_TTS_VOICE: z.string().trim().min(1).default('nova'),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  return parsed.data;
}

export function hasOpenAiKey(env: AppEnv): boolean {
  return env.OPENAI_API_KEY !== undefined;
}

/** Safe to log: never contains API keys or credential values. */
export function publicEnvSummary(env: AppEnv): Record<string, string | number | boolean | readonly string[]> {
  return {
    NODE_ENV: env.NODE_ENV,
    HOST: env.HOST,
    PORT: env.PORT,
    DATABASE_PATH: env.DATABASE_PATH,
    CORS_ORIGINS: env.CORS_ORIGINS,
    LOG_LEVEL: env.LOG_LEVEL,
    SHUTDOWN_TIMEOUT_MS: env.SHUTDOWN_TIMEOUT_MS,
    SERVICE_VERSION: env.SERVICE_VERSION,
    hasOpenAiKey: hasOpenAiKey(env),
    OPENAI_STT_MODEL: env.OPENAI_STT_MODEL,
    OPENAI_TTS_MODEL: env.OPENAI_TTS_MODEL,
    OPENAI_TTS_VOICE: env.OPENAI_TTS_VOICE,
  };
}

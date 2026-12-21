import { z } from 'zod'

/**
 * Every environment variable the API reads, validated once at startup.
 * A missing or malformed value stops the app immediately instead of failing later.
 */
const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    /** Access tokens are short-lived; apps renew them with a refresh token. */
    JWT_EXPIRES_IN: z.string().default('15m'),
    /** How long a rider or driver stays signed in without opening the app. */
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(60),
    /** Admins sign in again more often: their access is worth more to an attacker. */
    ADMIN_REFRESH_TOKEN_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(12),
    /**
     * Whether this process delivers outbox events. Leave on: several copies can run it
     * together safely. Turn off only for a process that must not send anything.
     */
    OUTBOX_RELAY_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    /**
     * How many proxies sit in front of the API (e.g. 1 for Nginx, 2 for Cloudflare + Nginx).
     * Needed to see the real client IP for rate limits. 0 = trust none (direct exposure).
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Optional. Without it, address search uses a small built-in list of Dhaka places. */
    GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
    /**
     * Private S3-compatible storage for driver documents. Optional in development
     * (uploads then answer 503); required in production.
     */
    STORAGE_BUCKET: z.string().min(1).optional(),
    STORAGE_REGION: z.string().min(1).default('us-east-1'),
    /** Empty for AWS; set for MinIO, Cloudflare R2 or a local provider. */
    STORAGE_ENDPOINT: z.url().optional(),
    STORAGE_ACCESS_KEY_ID: z.string().min(1).optional(),
    STORAGE_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    STORAGE_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
  })
  .superRefine((env, context) => {
    if (env.NODE_ENV !== 'production') return
    for (const key of [
      'STORAGE_BUCKET',
      'STORAGE_ACCESS_KEY_ID',
      'STORAGE_SECRET_ACCESS_KEY',
    ] as const) {
      if (!env[key])
        context.addIssue({ code: 'custom', path: [key], message: 'Required in production' })
    }
  })

export type Env = z.infer<typeof EnvSchema>

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw)
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n')
    throw new Error(`Invalid environment variables:\n${problems}`)
  }
  return result.data
}

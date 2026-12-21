import { z } from 'zod'

/**
 * Every environment variable the API reads, validated once at startup.
 * A missing or malformed value stops the app immediately instead of failing later.
 */
const EnvSchema = z.object({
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
   * How many proxies sit in front of the API (e.g. 1 for Nginx, 2 for Cloudflare + Nginx).
   * Needed to see the real client IP for rate limits. 0 = trust none (direct exposure).
   */
  /**
   * Whether this process delivers outbox events. Leave on: several copies can run it
   * together safely. Turn off only for a process that must not send anything.
   */
  OUTBOX_RELAY_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /** Optional. Without it, address search uses a small built-in list of Dhaka places. */
  GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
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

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
    /** Optional streaming replica for lag-tolerant reads (history, admin lists, reports). */
    DATABASE_REPLICA_URL: z.url().optional(),
    /** Reads go back to the primary while the replica is further behind than this. */
    REPLICA_MAX_LAG_SECONDS: z.coerce.number().min(1).max(600).default(10),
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
    /**
     * Address search tries Google, then Barikoi, then a small built-in list of Dhaka places;
     * a provider without a key is left out. Both keys are optional.
     */
    GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
    GOOGLE_PLACES_URL: z.url().default('https://places.googleapis.com/v1/places:searchText'),
    BARIKOI_API_KEY: z.string().min(1).optional(),
    BARIKOI_BASE_URL: z.url().default('https://barikoi.xyz'),
    /** Log detail; default info in production, debug elsewhere (e.g. warn for load tests). */
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    /** Prometheus metrics port, private network only (not behind Nginx). 0 turns it off. */
    METRICS_PORT: z.coerce.number().int().min(0).max(65535).default(9464),
    /**
     * Read by src/telemetry.ts before the app starts (listed here to be validated):
     * traces go to this OTLP/HTTP collector when set; errors go to Sentry when SENTRY_DSN is set.
     */
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
    OTEL_SERVICE_NAME: z.string().min(1).optional(),
    SENTRY_DSN: z.url().optional(),
    SENTRY_ENVIRONMENT: z.string().min(1).optional(),
    SENTRY_RELEASE: z.string().min(1).optional(),
    /** Outside-service circuit breakers: failures in a row that open one, and for how long. */
    BREAKER_FAILURE_THRESHOLD: z.coerce.number().int().min(1).max(100).default(5),
    BREAKER_OPEN_SECONDS: z.coerce.number().int().min(1).max(3600).default(30),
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
    /** Seconds a driver has to answer a ride offer. */
    DISPATCH_OFFER_SECONDS: z.coerce.number().int().min(3).max(60).default(15),
    /** Platform commission in basis points (2000 = 20%). A placeholder until pricing is decided. */
    PLATFORM_COMMISSION_BPS: z.coerce.number().int().min(0).max(10_000).default(2000),
    /** Expo push endpoint (override only for tests or a proxy). */
    EXPO_PUSH_URL: z.url().default('https://exp.host/--/api/v2/push/send'),
    EXPO_RECEIPTS_URL: z.url().default('https://exp.host/--/api/v2/push/getReceipts'),
    /** Expo access token, if "enhanced push security" is on for the project. */
    EXPO_ACCESS_TOKEN: z.string().optional(),
    /** Run the push worker in this process. Production: one worker process, API copies off. */
    PUSH_WORKER_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    /** How long to wait before asking Expo whether pushes reached Apple/Google. */
    PUSH_RECEIPT_DELAY_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(15 * 60_000),
    /** Drop trip_events months older than this (0 = keep forever). The audit log is never dropped. */
    TRIP_EVENTS_RETENTION_MONTHS: z.coerce.number().int().min(0).max(240).default(0),
    /** Credit both riders get when a referred friend finishes their first ride (5000 = ৳50). */
    REFERRAL_REWARD_POISHA: z.coerce.number().int().min(0).max(100_000).default(5000),
    /** Most referral rewards one rider can earn per calendar month (stops farming). */
    REFERRAL_MONTHLY_CAP: z.coerce.number().int().min(0).max(1000).default(20),
    /** This API's public address; payment providers call back to it. */
    PUBLIC_API_URL: z.url().default('http://localhost:3000/api/v1'),
    /** Where the payment result page sends the rider (the rider app's link). */
    RIDER_APP_RETURN_URL: z.string().min(1).default('choloo-rider://payment'),
    /** bKash Tokenized Checkout. All five set → bKash is offered. */
    BKASH_BASE_URL: z.url().optional(),
    BKASH_APP_KEY: z.string().min(1).optional(),
    BKASH_APP_SECRET: z.string().min(1).optional(),
    BKASH_USERNAME: z.string().min(1).optional(),
    BKASH_PASSWORD: z.string().min(1).optional(),
    /** SSLCommerz (cards). Store id and password set → cards are offered. */
    SSLCOMMERZ_BASE_URL: z.url().default('https://sandbox.sslcommerz.com'),
    SSLCOMMERZ_STORE_ID: z.string().min(1).optional(),
    SSLCOMMERZ_STORE_PASSWORD: z.string().min(1).optional(),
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
  // `KEY=` in an env file means "not set", as the .env.example files use it.
  const cleaned = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== ''))
  const result = EnvSchema.safeParse(cleaned)
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n')
    throw new Error(`Invalid environment variables:\n${problems}`)
  }
  return result.data
}

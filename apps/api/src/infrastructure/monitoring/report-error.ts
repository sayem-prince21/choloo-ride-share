import * as Sentry from '@sentry/node'

/**
 * Sends an unexpected error to Sentry with some context. Does nothing when SENTRY_DSN is not
 * set (src/telemetry.ts didn't start Sentry). Context must never hold phone numbers, PINs,
 * tokens or message text: ids and names of things only.
 */
export function reportError(error: unknown, context: Record<string, string | number> = {}): void {
  if (!Sentry.getClient()) return
  Sentry.withScope((scope) => {
    for (const [key, value] of Object.entries(context)) scope.setTag(key, String(value))
    Sentry.captureException(error)
  })
}

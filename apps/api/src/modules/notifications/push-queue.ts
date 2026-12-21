import type { ConnectionOptions } from 'bullmq'
import type { PushMessage } from './push-sender.js'

export const PUSH_QUEUE_NAME = 'push'
export const PUSH_QUEUE = Symbol('PUSH_QUEUE')

export type PushJob =
  | { name: 'send'; data: { messages: PushMessage[] } }
  | { name: 'receipts'; data: { tickets: { id: string; token: string }[] } }

/** Retries for Expo trouble: 5 tries over about 2½ minutes, then the job waits in "failed". */
export const PUSH_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { count: 1_000 },
  // Failed jobs stay (up to a week) so they can be looked at and retried.
  removeOnFail: { age: 7 * 24 * 3600 },
} as const

/** BullMQ wants its own connection settings, with no per-command retry limit. */
export function bullConnection(redisUrl: string): ConnectionOptions {
  const url = new URL(redisUrl)
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  }
}

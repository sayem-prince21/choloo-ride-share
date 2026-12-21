import { withSpan } from '../monitoring/with-span.js'
import { reportError } from '../monitoring/report-error.js'
import { Inject, Injectable, Logger } from '@nestjs/common'
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { and, asc, eq, isNull, lt, lte, sql } from 'drizzle-orm'
import type { Env } from '../../config/env.js'
import { DATABASE } from '../database/database.module.js'
import type { Database } from '../database/database.module.js'
import { idempotencyKeys, outboxEvents } from '../database/schema.js'

export interface OutboxEvent<P = unknown> {
  id: number
  topic: string
  aggregateId: string
  payload: P
}
export type OutboxHandler<P = unknown> = (event: OutboxEvent<P>) => Promise<void>

/** Anything that can run an insert: the database or an open transaction. */
type Writer = Pick<Database, 'insert'>

const BATCH_SIZE = 50
const POLL_EVERY_MS = 1_000
/** After this many failed attempts an event stops being retried (a "dead letter"). */
export const MAX_ATTEMPTS = 10
const CLEANUP_EVERY_MS = 60 * 60 * 1000
const KEEP_PUBLISHED_DAYS = 7

/**
 * Transactional outbox.
 *
 * Code that changes data calls `add(tx, …)` inside its own transaction, so the change
 * and the event describing it are saved together or not at all. The relay then
 * delivers the event to its handler (sockets, push, dispatch) and marks it published.
 *
 * - If the server stops after the commit, the event is still in the table and the
 *   next relay run delivers it. Delivery is "at least once": handlers must be safe to
 *   run twice.
 * - Several API copies can run the relay together: each locks the rows it takes
 *   (`FOR UPDATE SKIP LOCKED`), so no event is handled by two copies at once.
 * - A failing handler is retried with growing delays (2 s, 4 s, 8 s … up to 5 min);
 *   after MAX_ATTEMPTS the event is kept as a dead letter for an operator to look at.
 */
@Injectable()
export class OutboxService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Outbox')
  private readonly handlers = new Map<string, OutboxHandler>()
  private timer: NodeJS.Timeout | null = null
  private cleanupTimer: NodeJS.Timeout | null = null
  private running = false
  private runAgain = false
  private stopped = false

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Records an event. Pass the transaction that makes the change it describes.
   * `notBefore` delays delivery (e.g. "check this offer when it expires").
   */
  async add(
    writer: Writer,
    topic: string,
    aggregateId: string,
    payload: unknown,
    notBefore?: Date,
  ): Promise<void> {
    await writer
      .insert(outboxEvents)
      .values({ topic, aggregateId, payload, ...(notBefore && { availableAt: notBefore }) })
  }

  register<P>(topic: string, handler: OutboxHandler<P>): void {
    this.handlers.set(topic, handler as OutboxHandler)
  }

  /** Deliver now instead of waiting for the next poll. Call after a commit. */
  nudge(): void {
    if (this.config.get('OUTBOX_RELAY_ENABLED', { infer: true })) void this.drain()
  }

  onApplicationBootstrap(): void {
    if (!this.config.get('OUTBOX_RELAY_ENABLED', { infer: true })) return
    this.timer = setInterval(() => void this.drain(), POLL_EVERY_MS)
    this.cleanupTimer = setInterval(() => void this.cleanup(), CLEANUP_EVERY_MS)
    void this.drain()
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
    if (this.cleanupTimer) clearInterval(this.cleanupTimer)
    // Let a batch in progress finish so its events are marked correctly.
    while (this.running) await new Promise((resolve) => setTimeout(resolve, 50))
  }

  /** Runs batches until nothing is due. Only one drain runs per process at a time. */
  private async drain(): Promise<void> {
    if (this.stopped) return
    if (this.running) {
      this.runAgain = true
      return
    }
    this.running = true
    try {
      let handled: number
      do {
        this.runAgain = false
        handled = await this.processBatch()
      } while (!this.stopped && (handled === BATCH_SIZE || this.runAgain))
    } catch (error) {
      this.logger.error(`Relay batch failed: ${error instanceof Error ? error.message : error}`)
    } finally {
      this.running = false
    }
  }

  private processBatch(): Promise<number> {
    return this.db.transaction(async (tx) => {
      const due = await tx
        .select()
        .from(outboxEvents)
        .where(
          and(
            isNull(outboxEvents.publishedAt),
            lt(outboxEvents.attempts, MAX_ATTEMPTS),
            lte(outboxEvents.availableAt, sql`now()`),
          ),
        )
        .orderBy(asc(outboxEvents.id))
        .limit(BATCH_SIZE)
        .for('update', { skipLocked: true })

      for (const row of due) {
        const handler = this.handlers.get(row.topic)
        try {
          if (!handler) throw new Error(`No handler for topic "${row.topic}"`)
          await withSpan(`outbox ${row.topic}`, { 'outbox.event_id': row.id }, () =>
            handler({
              id: row.id,
              topic: row.topic,
              aggregateId: row.aggregateId,
              payload: row.payload,
            }),
          )
          await tx
            .update(outboxEvents)
            .set({ publishedAt: new Date() })
            .where(eq(outboxEvents.id, row.id))
        } catch (error) {
          const attempts = row.attempts + 1
          const message = error instanceof Error ? error.message : String(error)
          const delayMs = Math.min(2 ** attempts * 1000, 5 * 60 * 1000)
          await tx
            .update(outboxEvents)
            .set({ attempts, lastError: message, availableAt: new Date(Date.now() + delayMs) })
            .where(eq(outboxEvents.id, row.id))
          const level = attempts >= MAX_ATTEMPTS ? 'error' : 'warn'
          this.logger[level](
            `Event ${row.id} (${row.topic}) failed, attempt ${attempts}: ${message}`,
          )
          // A dead letter needs a person (Admin → System); earlier failures may still heal.
          if (attempts >= MAX_ATTEMPTS)
            reportError(error, { outbox_topic: row.topic, outbox_event: String(row.id) })
        }
      }
      return due.length
    })
  }

  /** Removes delivered events and expired idempotency keys after a while. */
  private async cleanup(): Promise<void> {
    try {
      const cutoff = new Date(Date.now() - KEEP_PUBLISHED_DAYS * 86_400_000)
      await this.db.delete(outboxEvents).where(lt(outboxEvents.publishedAt, cutoff))
      await this.db.delete(idempotencyKeys).where(lt(idempotencyKeys.expiresAt, new Date()))
    } catch (error) {
      this.logger.warn(`Cleanup failed: ${error instanceof Error ? error.message : error}`)
    }
  }
}

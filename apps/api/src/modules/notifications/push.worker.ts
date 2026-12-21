import { withSpan } from '../../infrastructure/monitoring/with-span.js'
import { reportError } from '../../infrastructure/monitoring/report-error.js'
import { hostname } from 'node:os'
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { DelayedError, UnrecoverableError, Worker } from 'bullmq'
import type { Job, Queue } from 'bullmq'
import { inArray } from 'drizzle-orm'
import type { Env } from '../../config/env.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { deviceTokens } from '../../infrastructure/database/schema.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import type { Redis } from 'ioredis'
import { PUSH_JOB_OPTIONS, PUSH_QUEUE, PUSH_QUEUE_NAME, bullConnection } from './push-queue.js'
import type { PushJob } from './push-queue.js'
import { CircuitOpenError } from '../../infrastructure/resilience/circuit-breaker.js'
import { PUSH_SENDER, RetryablePushError } from './push-sender.js'
import type { PushMessage, PushSender } from './push-sender.js'

/** Each worker process says it is alive this often; the admin System page lists them. */
export const HEARTBEAT_PREFIX = 'workers:heartbeat:'
const HEARTBEAT_EVERY_MS = 20_000
const HEARTBEAT_TTL_SECONDS = 60

/** Expo's word for a phone that uninstalled the app or turned notifications off for good. */
const DEAD_TOKEN = 'DeviceNotRegistered'

/**
 * Sends queued pushes to Expo. Runs in the API by default; in production run it as its own
 * process (`node dist/worker.js`) and set PUSH_WORKER_ENABLED=false on the API copies.
 */
@Injectable()
export class PushWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('PushWorker')
  private worker?: Worker
  private heartbeat?: NodeJS.Timeout
  private readonly workerId = `${hostname()}:${process.pid}`

  constructor(
    private readonly config: ConfigService<Env, true>,
    @Inject(PUSH_SENDER) private readonly sender: PushSender,
    @Inject(PUSH_QUEUE) private readonly queue: Queue,
    @Inject(DATABASE) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit(): void {
    if (!this.config.get('PUSH_WORKER_ENABLED', { infer: true })) return
    this.worker = new Worker(PUSH_QUEUE_NAME, (job, token) => this.process(job as Job, token), {
      connection: bullConnection(this.config.get('REDIS_URL', { infer: true })),
      concurrency: 5,
    })
    const beat = () =>
      void this.redis
        .set(
          `${HEARTBEAT_PREFIX}${this.workerId}`,
          new Date().toISOString(),
          'EX',
          HEARTBEAT_TTL_SECONDS,
        )
        .catch(() => undefined)
    beat()
    this.heartbeat = setInterval(beat, HEARTBEAT_EVERY_MS)
    this.worker.on('failed', (job, error) => {
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
        this.logger.error(`Push job ${job.id} (${job.name}) gave up: ${error.message}`)
        reportError(error, { push_job: job.name, job_id: String(job.id) })
      }
    })
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.heartbeat)
    await this.worker?.close()
    await this.redis.del(`${HEARTBEAT_PREFIX}${this.workerId}`).catch(() => undefined)
  }

  private async process(job: Job, token?: string): Promise<void> {
    const typed = { name: job.name, data: job.data } as PushJob
    try {
      await withSpan(`push ${typed.name}`, { 'job.id': String(job.id) }, () =>
        typed.name === 'send'
          ? this.send(typed.data.messages)
          : this.checkReceipts(typed.data.tickets),
      )
    } catch (error) {
      // Expo has been failing and was not called: wait until it may be back, without
      // using up one of the job's tries, so an outage of any length loses no pushes.
      if (error instanceof CircuitOpenError && token) {
        await job.moveToDelayed(Date.now() + Math.max(error.retryInMs, 1000), token)
        throw new DelayedError()
      }
      // Only provider trouble is worth retrying; a bad request would fail the same way again.
      if (error instanceof RetryablePushError) throw error
      throw new UnrecoverableError(error instanceof Error ? error.message : String(error))
    }
  }

  private async send(messages: PushMessage[]): Promise<void> {
    const tickets = await this.sender.send(messages)
    const dead: string[] = []
    const accepted: { id: string; token: string }[] = []
    tickets.forEach((ticket, index) => {
      const token = messages[index]!.token
      if (ticket.status === 'ok') accepted.push({ id: ticket.id, token })
      else if (ticket.error === DEAD_TOKEN) dead.push(token)
    })
    await this.forget(dead)
    if (accepted.length > 0) {
      // Expo tells us later whether Apple/Google took them; dead phones show up there too.
      await this.queue.add(
        'receipts',
        { tickets: accepted },
        {
          ...PUSH_JOB_OPTIONS,
          delay: this.config.get('PUSH_RECEIPT_DELAY_MS', { infer: true }),
        },
      )
    }
  }

  private async checkReceipts(tickets: { id: string; token: string }[]): Promise<void> {
    const failed = await this.sender.failedReceipts(tickets.map((ticket) => ticket.id))
    const dead = tickets
      .filter((ticket) => failed.get(ticket.id) === DEAD_TOKEN)
      .map((ticket) => ticket.token)
    await this.forget(dead)
    const other = [...failed.values()].filter((error) => error !== DEAD_TOKEN)
    if (other.length > 0)
      this.logger.warn(`${other.length} pushes failed: ${[...new Set(other)].join(', ')}`)
  }

  /** Phones that will never receive pushes again: stop sending to them. */
  private async forget(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return
    await this.db.delete(deviceTokens).where(inArray(deviceTokens.token, tokens))
    this.logger.log(`Removed ${tokens.length} dead push tokens`)
  }
}

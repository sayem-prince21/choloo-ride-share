import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { DeadOutboxEvent, FailedJob, SystemStatus } from '@choloo/types'
import type { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import { and, desc, gte, isNull, sql } from 'drizzle-orm'
import { DATABASE, ReplicaRouter } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { outboxEvents } from '../../infrastructure/database/schema.js'
import { MAX_ATTEMPTS, OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PUSH_QUEUE } from '../notifications/push-queue.js'
import { HEARTBEAT_PREFIX } from '../notifications/push.worker.js'
import { PARTITIONED_TABLES } from './maintenance.worker.js'
import { BreakerRegistry } from '../../infrastructure/resilience/breaker-registry.js'

/** Background work an operator can see and fix: the push queue and the outbox. */
@Injectable()
export class SystemService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(PUSH_QUEUE) private readonly queue: Queue,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly replica: ReplicaRouter,
    private readonly breakerRegistry: BreakerRegistry,
  ) {}

  async status(): Promise<SystemStatus> {
    const counts = await this.queue.getJobCounts(
      'waiting',
      'active',
      'delayed',
      'failed',
      'completed',
    )
    const [outbox] = await this.db
      .select({
        pending: sql<number>`count(*) FILTER (WHERE ${outboxEvents.attempts} < ${MAX_ATTEMPTS})::int`,
        dead: sql<number>`count(*) FILTER (WHERE ${outboxEvents.attempts} >= ${MAX_ATTEMPTS})::int`,
        oldest: sql<
          number | null
        >`extract(epoch FROM now() - min(${outboxEvents.createdAt}) FILTER (WHERE ${outboxEvents.attempts} < ${MAX_ATTEMPTS} AND ${outboxEvents.availableAt} <= now()))::int`,
      })
      .from(outboxEvents)
      .where(isNull(outboxEvents.publishedAt))
    return {
      pushQueue: {
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        delayed: counts.delayed ?? 0,
        failed: counts.failed ?? 0,
        completed: counts.completed ?? 0,
      },
      workers: await this.workers(),
      replica: this.replica.state,
      breakers: await this.breakers(),
      partitions: await this.partitions(),
      outbox: {
        pending: outbox?.pending ?? 0,
        oldestPendingSeconds: outbox?.oldest ?? null,
        dead: outbox?.dead ?? 0,
      },
    }
  }

  async failedJobs(): Promise<FailedJob[]> {
    const jobs = await this.queue.getFailed(0, 99)
    return jobs.map((job) => ({
      id: String(job.id),
      name: job.name,
      failedReason: job.failedReason ?? '',
      attemptsMade: job.attemptsMade,
      failedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
      messages: Array.isArray(job.data?.messages)
        ? job.data.messages.length
        : Array.isArray(job.data?.tickets)
          ? job.data.tickets.length
          : 0,
    }))
  }

  async retryJob(id: string, admin: AuthUser): Promise<void> {
    const job = await this.queue.getJob(id)
    if (!job) throw new NotFoundException('Job not found')
    if (!(await job.isFailed())) throw new ConflictException('Only failed jobs can be retried')
    await job.retry('failed')
    await this.audit.record({
      actorId: admin.id,
      action: 'job.retried',
      targetType: 'job',
      targetId: id,
      details: { name: job.name },
    })
  }

  async discardJob(id: string, admin: AuthUser): Promise<void> {
    const job = await this.queue.getJob(id)
    if (!job) throw new NotFoundException('Job not found')
    if (!(await job.isFailed())) throw new ConflictException('Only failed jobs can be discarded')
    await job.remove()
    await this.audit.record({
      actorId: admin.id,
      action: 'job.discarded',
      targetType: 'job',
      targetId: id,
      details: { name: job.name },
    })
  }

  async deadEvents(): Promise<DeadOutboxEvent[]> {
    const rows = await this.db
      .select()
      .from(outboxEvents)
      .where(and(isNull(outboxEvents.publishedAt), gte(outboxEvents.attempts, MAX_ATTEMPTS)))
      .orderBy(desc(outboxEvents.createdAt))
      .limit(100)
    return rows.map((row) => ({
      id: row.id,
      topic: row.topic,
      aggregateId: row.aggregateId,
      attempts: row.attempts,
      lastError: row.lastError,
      createdAt: row.createdAt.toISOString(),
    }))
  }

  /** After fixing the cause, give a dead event a fresh set of tries. */
  async retryEvent(id: number, admin: AuthUser): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(outboxEvents)
        .set({ attempts: 0, availableAt: new Date(), lastError: null })
        .where(
          and(
            sql`${outboxEvents.id} = ${id}`,
            isNull(outboxEvents.publishedAt),
            gte(outboxEvents.attempts, MAX_ATTEMPTS),
          ),
        )
        .returning({ topic: outboxEvents.topic })
      if (!row) {
        const [exists] = await tx
          .select({ id: outboxEvents.id })
          .from(outboxEvents)
          .where(sql`${outboxEvents.id} = ${id}`)
        throw exists
          ? new ConflictException('This event is not dead')
          : new NotFoundException('Event not found')
      }
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'outbox.retried',
          targetType: 'outbox',
          targetId: String(id),
          details: { topic: row.topic },
        },
        tx,
      )
    })
    this.outbox.nudge()
  }

  /** Merges every process's breakers by name; the worst state wins. */
  private async breakers(): Promise<SystemStatus['breakers']> {
    const rank = { closed: 0, half_open: 1, open: 2 } as const
    const merged = new Map<string, SystemStatus['breakers'][number]>()
    for (const { breakers } of await this.breakerRegistry.cluster()) {
      for (const b of breakers) {
        const row = merged.get(b.name) ?? {
          name: b.name,
          state: 'closed' as const,
          processes: 0,
          openIn: 0,
          lastError: null,
          lastErrorAt: null,
        }
        row.processes += 1
        if (b.state !== 'closed') row.openIn += 1
        if (rank[b.state] > rank[row.state]) row.state = b.state
        if (b.lastErrorAt && (!row.lastErrorAt || b.lastErrorAt > Date.parse(row.lastErrorAt))) {
          row.lastError = b.lastError
          row.lastErrorAt = new Date(b.lastErrorAt).toISOString()
        }
        merged.set(b.name, row)
      }
    }
    return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Months of partitions ready ahead, and rows that landed in the catch-all partition. */
  private async partitions(): Promise<SystemStatus['partitions']> {
    return Promise.all(
      PARTITIONED_TABLES.map(async (table) => {
        const result = await this.db.execute<{ ahead: number | null; stray: number }>(sql`
          SELECT
            (SELECT max((substring(c.relname from '_y([0-9]{4})m')::int - extract(year FROM now())::int) * 12
                 + substring(c.relname from 'm([0-9]{2})$')::int - extract(month FROM now())::int)
             FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
             WHERE i.inhparent = ${table}::regclass AND c.relname ~ '_y[0-9]{4}m[0-9]{2}$') AS ahead,
            (SELECT count(*)::int FROM (SELECT 1 FROM ${sql.raw(`"${table}_default"`)} LIMIT 100000) d) AS stray`)
        const row = result.rows[0]
        return { table, monthsAhead: row?.ahead ?? -1, defaultRows: row?.stray ?? 0 }
      }),
    )
  }

  private async workers(): Promise<SystemStatus['workers']> {
    const keys: string[] = []
    let cursor = '0'
    do {
      const [next, found] = await this.redis.scan(
        cursor,
        'MATCH',
        `${HEARTBEAT_PREFIX}*`,
        'COUNT',
        100,
      )
      cursor = next
      keys.push(...found)
    } while (cursor !== '0')
    if (keys.length === 0) return []
    const seen = await this.redis.mget(keys)
    return keys
      .map((key, index) => ({
        id: key.slice(HEARTBEAT_PREFIX.length),
        lastSeen: seen[index] ?? '',
      }))
      .filter((worker) => worker.lastSeen)
      .sort((a, b) => a.id.localeCompare(b.id))
  }
}

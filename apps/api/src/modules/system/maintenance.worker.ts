import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Queue, Worker } from 'bullmq'
import { sql } from 'drizzle-orm'
import type { Env } from '../../config/env.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { bullConnection } from '../notifications/push-queue.js'

/** Tables split into monthly partitions (migration 0020). */
export const PARTITIONED_TABLES = ['trip_events', 'audit_log'] as const
const MONTHS_AHEAD = 3
const QUEUE = 'maintenance'

/**
 * Daily housekeeping, run by the worker process: create next months' partitions, and drop
 * trip_events months past TRIP_EVENTS_RETENTION_MONTHS if that is set. The audit log is
 * never dropped.
 */
@Injectable()
export class MaintenanceWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Maintenance')
  private queue?: Queue
  private worker?: Worker

  constructor(
    private readonly config: ConfigService<Env, true>,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async onModuleInit(): Promise<void> {
    // The same switch as the push worker: background work runs in worker processes only.
    if (!this.config.get('PUSH_WORKER_ENABLED', { infer: true })) return
    const connection = bullConnection(this.config.get('REDIS_URL', { infer: true }))
    this.queue = new Queue(QUEUE, { connection })
    // One schedule for the whole cluster, however many workers start.
    await this.queue.upsertJobScheduler(
      'partitions-daily',
      { pattern: '15 3 * * *', tz: 'Asia/Dhaka' },
      { name: 'partitions' },
    )
    this.worker = new Worker(QUEUE, () => this.run(), { connection })
    // Also right away, so a fresh deploy never waits until 3 am.
    await this.run().catch((error) => this.logger.error(`Partition maintenance failed: ${error}`))
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close()
    await this.queue?.close()
  }

  async run(): Promise<void> {
    for (const table of PARTITIONED_TABLES) {
      const result = await this.db.execute<{ created: number }>(
        sql`SELECT ensure_monthly_partitions(${table}, ${MONTHS_AHEAD}) AS created`,
      )
      const created = result.rows[0]?.created ?? 0
      if (created > 0) this.logger.log(`Created ${created} partitions for ${table}`)
    }
    const keep = this.config.get('TRIP_EVENTS_RETENTION_MONTHS', { infer: true })
    if (keep > 0) await this.dropOld('trip_events', keep)
  }

  /** Detach and drop whole months older than `keepMonths` (instant, unlike DELETE). */
  private async dropOld(table: string, keepMonths: number): Promise<void> {
    const old = await this.db.execute<{ name: string }>(sql`
      SELECT c.relname AS name FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
      WHERE i.inhparent = ${table}::regclass AND c.relname ~ '_y[0-9]{4}m[0-9]{2}$'
        AND to_date(substring(c.relname from '_y([0-9]{4})m'), 'YYYY')
            + make_interval(months => substring(c.relname from 'm([0-9]{2})$')::int)
          <= date_trunc('month', now()) - make_interval(months => ${keepMonths} - 1)`)
    for (const { name } of old.rows) {
      await this.db.execute(sql.raw(`ALTER TABLE "${table}" DETACH PARTITION "${name}"`))
      await this.db.execute(sql.raw(`DROP TABLE "${name}"`))
      this.logger.warn(`Dropped ${name} (older than ${keepMonths} months)`)
    }
  }
}

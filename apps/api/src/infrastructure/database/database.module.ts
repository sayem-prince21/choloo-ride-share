import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common'
import type { OnApplicationShutdown, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import type { Env } from '../../config/env.js'
import * as schema from './schema.js'

export type Database = NodePgDatabase<typeof schema>

/** Injection tokens. Inject with `@Inject(DATABASE) private readonly db: Database`. */
export const DATABASE = Symbol('DATABASE')
/**
 * For reads that may be a few seconds old (history, admin lists, reports): the replica when
 * one is configured and caught up, otherwise the primary. Never use it right after a write
 * whose result the same request must see.
 */
export const READ_DATABASE = Symbol('READ_DATABASE')
const PG_POOL = Symbol('PG_POOL')
const REPLICA_POOL = Symbol('REPLICA_POOL')

const CHECK_EVERY_MS = 5_000

/**
 * Errors that mean "the replica itself is gone" (down, restarting, unreachable), as opposed
 * to a problem with the query. Codes: Postgres SQLSTATE class 08 and 57P0x, Node net errors.
 */
export function isConnectionError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string' && (code.startsWith('08') || /^57P0[1-3]$/.test(code))) return true
  if (
    typeof code === 'string' &&
    ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE'].includes(code)
  )
    return true
  const message = error instanceof Error ? error.message : ''
  return /Connection terminated|timeout exceeded when trying to connect/i.test(message)
}

/** Whether the replica is up and close enough behind the primary to read from. */
@Injectable()
export class ReplicaRouter implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Replica')
  private healthy = false
  private lag: number | null = null
  private timer?: NodeJS.Timeout
  private readonly replica?: Database

  constructor(
    @Inject(DATABASE) private readonly primary: Database,
    @Inject(REPLICA_POOL) private readonly replicaPool: Pool | null,
    private readonly config: ConfigService<Env, true>,
    @Inject(PG_POOL) primaryPool: Pool,
  ) {
    if (!replicaPool) return
    // Failover inside a request: the health check runs every 5 s, so a read can still reach
    // a replica that just went down. Such a read is answered by the primary instead of
    // failing, and the replica is taken out of use at once.
    const replicaQuery = replicaPool.query.bind(replicaPool) as (
      ...args: unknown[]
    ) => Promise<unknown>
    const primaryQuery = primaryPool.query.bind(primaryPool) as (
      ...args: unknown[]
    ) => Promise<unknown>
    ;(replicaPool as unknown as { query: unknown }).query = async (...args: unknown[]) => {
      try {
        return await replicaQuery(...args)
      } catch (error) {
        if (!isConnectionError(error)) throw error
        this.markDown(error)
        return primaryQuery(...args)
      }
    }
    this.replica = drizzle(replicaPool, { schema })
  }

  private markDown(error: unknown): void {
    if (!this.healthy) return
    this.healthy = false
    this.lag = null
    this.logger.warn(
      `Replica failed a read, reading from the primary: ${error instanceof Error ? error.message : error}`,
    )
  }

  /** The database to read from right now. */
  get db(): Database {
    return this.replica && this.healthy ? this.replica : this.primary
  }

  get state(): { configured: boolean; healthy: boolean; lagSeconds: number | null } {
    return { configured: Boolean(this.replica), healthy: this.healthy, lagSeconds: this.lag }
  }

  async onModuleInit(): Promise<void> {
    if (!this.replica) return
    await this.check()
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS)
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer)
    await this.replicaPool?.end()
  }

  /**
   * Lag in seconds: 0 when everything received is replayed (an idle primary is not "lag"),
   * otherwise the age of the last replayed transaction.
   */
  async check(): Promise<void> {
    const max = this.config.get('REPLICA_MAX_LAG_SECONDS', { infer: true })
    const wasHealthy = this.healthy
    try {
      const result = await this.replica!.execute<{ standby: boolean; lag: number | null }>(sql`
        SELECT pg_is_in_recovery() AS standby,
          CASE WHEN pg_last_wal_receive_lsn() = pg_last_wal_replay_lsn() THEN 0
               ELSE extract(epoch FROM now() - pg_last_xact_replay_timestamp()) END::float AS lag`)
      const row = result.rows[0]
      this.lag = row?.lag ?? null
      this.healthy = Boolean(row?.standby) && this.lag !== null && this.lag <= max
    } catch (error) {
      this.healthy = false
      this.lag = null
      if (wasHealthy)
        this.logger.warn(`Replica unreachable: ${error instanceof Error ? error.message : error}`)
    }
    if (wasHealthy !== this.healthy) {
      this.logger.log(
        this.healthy
          ? 'Reading from the replica'
          : `Reading from the primary (replica lag ${this.lag ?? '?'}s)`,
      )
    }
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new Pool({ connectionString: config.get('DATABASE_URL', { infer: true }) }),
    },
    {
      provide: DATABASE,
      inject: [PG_POOL],
      useFactory: (pool: Pool): Database => drizzle(pool, { schema }),
    },
    {
      provide: REPLICA_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Pool | null => {
        const url = config.get('DATABASE_REPLICA_URL', { infer: true })
        if (!url) return null
        const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 })
        // A replica restart must not crash the API; the health check notices.
        pool.on('error', () => undefined)
        return pool
      },
    },
    ReplicaRouter,
    {
      provide: READ_DATABASE,
      inject: [ReplicaRouter],
      // Looks like a Database, but every call goes to whichever side is right at that moment.
      useFactory: (router: ReplicaRouter): Database =>
        new Proxy({} as Database, {
          get: (_target, property) => {
            const db = router.db as unknown as Record<PropertyKey, unknown>
            const value = db[property]
            return typeof value === 'function' ? value.bind(db) : value
          },
        }),
    },
  ],
  exports: [DATABASE, READ_DATABASE, ReplicaRouter],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end()
  }
}

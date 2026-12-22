import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { GpsFlag, GpsFlagKind, GpsHold, ReleaseGpsHoldInput } from '@choloo/types'
import { and, desc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm'
import { Counter } from 'prom-client'
import { Redis } from 'ioredis'
import { DATABASE, READ_DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { drivers, gpsFlags, users } from '../../infrastructure/database/schema.js'
import { MetricsService } from '../../infrastructure/metrics/metrics.service.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'

/** Rejected fake-GPS pings within a day that keep a driver offline until an admin looks. */
export const HOLD_AFTER_STRIKES = 5
const STRIKE_WINDOW_SECONDS = 24 * 3600
/** One evidence row per kind per driver in this time; a spoofing phone pings every 4 s. */
const FLAG_EVERY_SECONDS = 5 * 60

const keys = {
  strikes: (driverId: string) => `gps:strikes:${driverId}`,
  hold: (driverId: string) => `gps:hold:${driverId}`,
  flagged: (driverId: string, kind: GpsFlagKind) => `gps:flagged:${driverId}:${kind}`,
}

/**
 * Evidence and consequences for fake GPS: flags for admins to review, strikes for
 * locations we refused, and a hold that keeps a repeat offender offline.
 */
@Injectable()
export class GpsFlagsService {
  private readonly logger = new Logger('GPS')
  private readonly flagsCounter: Counter<'kind'>

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(READ_DATABASE) private readonly reader: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly audit: AuditService,
    metrics: MetricsService,
  ) {
    this.flagsCounter = new Counter({
      name: 'choloo_gps_flags_total',
      help: 'Suspicious driver locations, by kind (rejected pings and review-only flags)',
      labelNames: ['kind'],
      registers: [metrics.registry],
    })
  }

  /** Records a suspicious event for review (at most one row per kind per 5 min per driver). */
  async flag(
    driverId: string,
    kind: GpsFlagKind,
    details: GpsFlag['details'],
    tripId: string | null = null,
  ): Promise<void> {
    this.flagsCounter.inc({ kind })
    const fresh = await this.redis.set(
      keys.flagged(driverId, kind),
      '1',
      'EX',
      FLAG_EVERY_SECONDS,
      'NX',
    )
    if (fresh !== 'OK') return
    await this.db.insert(gpsFlags).values({ driverId, kind, details, tripId })
    this.logger.warn(`Driver ${driverId}: ${kind} ${JSON.stringify(details)}`)
  }

  /**
   * A ping was refused as fake. Returns true when this was one strike too many and the
   * driver is now on hold.
   */
  async strike(
    driverId: string,
    kind: GpsFlagKind,
    details: GpsFlag['details'],
    tripId: string | null,
  ): Promise<boolean> {
    await this.flag(driverId, kind, details, tripId)
    const results = await this.redis
      .multi()
      .incr(keys.strikes(driverId))
      .expire(keys.strikes(driverId), STRIKE_WINDOW_SECONDS, 'NX')
      .exec()
    const strikes = Number(results?.[0]?.[1] ?? 0)
    if (strikes < HOLD_AFTER_STRIKES) return false
    await this.db
      .update(drivers)
      .set({ gpsHoldSince: new Date() })
      .where(and(eq(drivers.userId, driverId), sql`${drivers.gpsHoldSince} IS NULL`))
    await this.redis.set(keys.hold(driverId), '1')
    this.logger.warn(`Driver ${driverId} held for fake GPS after ${HOLD_AFTER_STRIKES} strikes`)
    return true
  }

  /** Checked on every ping: Redis only. */
  async isHeldFast(driverId: string): Promise<boolean> {
    return (await this.redis.exists(keys.hold(driverId))) === 1
  }

  /** Checked when going online: the database decides (Redis may have been emptied). */
  async isHeld(driverId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ since: drivers.gpsHoldSince })
      .from(drivers)
      .where(eq(drivers.userId, driverId))
    const held = Boolean(row?.since)
    if (held) await this.redis.set(keys.hold(driverId), '1')
    return held
  }

  async release(admin: AuthUser, driverId: string, input: ReleaseGpsHoldInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(drivers)
        .set({ gpsHoldSince: null })
        .where(and(eq(drivers.userId, driverId), isNotNull(drivers.gpsHoldSince)))
        .returning({ id: drivers.userId })
      if (!row) throw new NotFoundException('This driver is not on hold')
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'driver.gps_hold_released',
          targetType: 'driver',
          targetId: driverId,
          details: { note: input.note },
        },
        tx,
      )
    })
    await this.redis.del(keys.hold(driverId), keys.strikes(driverId))
  }

  async listFlags(driverId?: string): Promise<GpsFlag[]> {
    const rows = await this.reader
      .select({
        flag: gpsFlags,
        driver: { id: users.id, name: users.name, phone: users.phone },
      })
      .from(gpsFlags)
      .innerJoin(users, eq(users.id, gpsFlags.driverId))
      .where(driverId ? eq(gpsFlags.driverId, driverId) : undefined)
      .orderBy(desc(gpsFlags.createdAt))
      .limit(200)
    return rows.map(({ flag, driver }) => ({
      id: flag.id,
      driver,
      kind: flag.kind,
      tripId: flag.tripId,
      details: flag.details,
      createdAt: flag.createdAt.toISOString(),
    }))
  }

  async listHolds(): Promise<GpsHold[]> {
    const held = await this.db
      .select({
        id: users.id,
        name: users.name,
        phone: users.phone,
        since: drivers.gpsHoldSince,
      })
      .from(drivers)
      .innerJoin(users, eq(users.id, drivers.userId))
      .where(isNotNull(drivers.gpsHoldSince))
      .orderBy(desc(drivers.gpsHoldSince))
    if (held.length === 0) return []
    const counts = await this.db
      .select({ driverId: gpsFlags.driverId, kind: gpsFlags.kind, n: sql<number>`count(*)::int` })
      .from(gpsFlags)
      .where(
        and(
          inArray(
            gpsFlags.driverId,
            held.map((h) => h.id),
          ),
          gte(gpsFlags.createdAt, sql`now() - interval '7 days'`),
        ),
      )
      .groupBy(gpsFlags.driverId, gpsFlags.kind)
    return held.map((h) => ({
      driver: { id: h.id, name: h.name, phone: h.phone },
      since: h.since!.toISOString(),
      flags: Object.fromEntries(
        counts.filter((c) => c.driverId === h.id).map((c) => [c.kind, c.n]),
      ),
    }))
  }
}

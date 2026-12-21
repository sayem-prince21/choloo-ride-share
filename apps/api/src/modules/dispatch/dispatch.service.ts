import { ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { REALTIME_EVENTS } from '@choloo/types'
import type {
  Coordinates,
  DriverStats,
  Language,
  Trip,
  TripOffer,
  VehicleType,
} from '@choloo/types'
import { and, count, eq, gt, gte, isNull, lte, sql } from 'drizzle-orm'
import { Redis } from 'ioredis'
import type { Env } from '../../config/env.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { tripEvents, tripOffers } from '../../infrastructure/database/schema.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { LocationService } from '../location/location.service.js'
import { PushService } from '../notifications/push.service.js'
import { newOfferText } from '../notifications/trip-messages.js'
import { RealtimeService } from '../realtime/realtime.service.js'
import {
  MISSED_OFFERS_LIMIT,
  REDISPATCH_FOR_MS,
  RETRY_WHEN_EMPTY_MS,
  driverEarnings,
  pickupEtaMinutes,
} from './domain/offer-terms.js'
import { selectCandidates } from './domain/select-candidates.js'
import type { Candidate } from './domain/select-candidates.js'

const SEARCH_RADIUS_METERS = 3000
const MAX_CANDIDATES = 5
export const OFFER_CHECK = 'trip.offer_check'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]
const missedKey = (driverId: string) => `drivers:missed-offers:${driverId}`

const FORCED_OFFLINE_TEXT: Record<Language, { title: string; body: string }> = {
  bn: {
    title: 'আপনাকে অফলাইন করা হয়েছে',
    body: 'পরপর কয়েকটি রাইডের অনুরোধের উত্তর দেননি। আবার রাইড পেতে অনলাইনে যান।',
  },
  en: {
    title: 'You were taken offline',
    body: "You didn't answer several ride requests in a row. Go online again to get rides.",
  },
}

/**
 * Offers trips to nearby drivers and keeps the offer records.
 *
 * A trip goes to up to five nearby drivers at once; each offer is open for
 * DISPATCH_OFFER_SECONDS (15 by default).
 * Only a driver with an open offer can accept, and only the first succeeds. When every
 * offer has expired or been rejected, the trip goes to the next nearest drivers, for up
 * to ten minutes. A driver who lets three offers in a row expire is taken offline.
 */
@Injectable()
export class DispatchService {
  private readonly logger = new Logger(DispatchService.name)

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly config: ConfigService<Env, true>,
    private readonly location: LocationService,
    private readonly realtime: RealtimeService,
    private readonly push: PushService,
    private readonly outbox: OutboxService,
  ) {}

  async findCandidates(
    pickup: Coordinates,
    vehicleType: VehicleType,
    excludedDriverIds: ReadonlySet<string> = new Set(),
  ): Promise<Candidate[]> {
    const nearby = await this.location.findNearbyDrivers(
      pickup,
      vehicleType,
      SEARCH_RADIUS_METERS,
      MAX_CANDIDATES + excludedDriverIds.size,
    )
    return selectCandidates(nearby, { excludedDriverIds, maxCandidates: MAX_CANDIDATES })
  }

  /**
   * Offers the trip to nearby drivers who haven't had it yet. Safe to call again: a
   * driver is offered a trip at most once. Returns how many drivers were reached.
   */
  async offerTrip(trip: Trip): Promise<number> {
    const already = await this.db
      .select({ driverId: tripOffers.driverId })
      .from(tripOffers)
      .where(eq(tripOffers.tripId, trip.id))
    const candidates = await this.findCandidates(
      trip.pickup,
      trip.vehicleType,
      new Set(already.map((row) => row.driverId)),
    )

    if (candidates.length === 0) {
      // Nobody nearby right now: look again shortly, while the request is fresh.
      if (Date.now() - Date.parse(trip.requestedAt) < REDISPATCH_FOR_MS) {
        await this.scheduleCheck(trip.id, new Date(Date.now() + RETRY_WHEN_EMPTY_MS))
      }
      return 0
    }

    const expiresAt = new Date(
      Date.now() + this.config.get('DISPATCH_OFFER_SECONDS', { infer: true }) * 1000,
    )
    const created = await this.db
      .insert(tripOffers)
      .values(
        candidates.map((candidate) => ({
          tripId: trip.id,
          driverId: candidate.driverId,
          distanceMeters: Math.round(candidate.distanceMeters),
          expiresAt,
        })),
      )
      .onConflictDoNothing()
      .returning({ driverId: tripOffers.driverId, distanceMeters: tripOffers.distanceMeters })

    for (const offer of created) {
      const payload = this.toOffer(trip, offer.distanceMeters, expiresAt)
      this.realtime.toUser(offer.driverId, REALTIME_EVENTS.tripOffered, payload)
      void this.push.notifyUsers(
        [offer.driverId],
        (language) => newOfferText(language, offer.distanceMeters),
        { tripId: trip.id, kind: 'offer' },
      )
    }
    // Look at the trip again the moment these offers run out.
    await this.scheduleCheck(trip.id, new Date(expiresAt.getTime() + 1000))
    this.logger.log(`Trip ${trip.id} offered to ${created.length} driver(s)`)
    return created.length
  }

  /**
   * Inside the accept transaction: the driver must hold an open, unexpired offer.
   * Everyone else's open offers for the trip are withdrawn in the same transaction.
   */
  async claimOffer(tx: Tx, tripId: string, driverId: string): Promise<void> {
    const now = new Date()
    const [claimed] = await tx
      .update(tripOffers)
      .set({ response: 'accepted', respondedAt: now })
      .where(
        and(
          eq(tripOffers.tripId, tripId),
          eq(tripOffers.driverId, driverId),
          isNull(tripOffers.response),
          gt(tripOffers.expiresAt, now),
        ),
      )
      .returning({ driverId: tripOffers.driverId })
    if (!claimed) throw new ForbiddenException('This request is not open for you any more')
    await this.withdrawOpenOffers(tx, tripId)
    await this.redis.del(missedKey(driverId))
  }

  /** The rider cancelled or the trip was taken: open offers stop counting. */
  async withdrawOpenOffers(tx: Tx | Database, tripId: string): Promise<void> {
    await tx
      .update(tripOffers)
      .set({ response: 'withdrawn', respondedAt: new Date() })
      .where(and(eq(tripOffers.tripId, tripId), isNull(tripOffers.response)))
  }

  /** Tells drivers whose offer was withdrawn (taken by someone else, or cancelled). */
  async notifyWithdrawn(tripId: string, exceptDriverId?: string): Promise<void> {
    const rows = await this.db
      .select({ driverId: tripOffers.driverId })
      .from(tripOffers)
      .where(and(eq(tripOffers.tripId, tripId), eq(tripOffers.response, 'withdrawn')))
    const driverIds = rows.map((row) => row.driverId).filter((id) => id !== exceptDriverId)
    this.realtime.toUsers(driverIds, REALTIME_EVENTS.offerWithdrawn, { tripId })
  }

  /** The driver says no. The trip moves on to others once no offer is open. */
  async reject(tripId: string, driverId: string): Promise<void> {
    const [rejected] = await this.db
      .update(tripOffers)
      .set({ response: 'rejected', respondedAt: new Date() })
      .where(
        and(
          eq(tripOffers.tripId, tripId),
          eq(tripOffers.driverId, driverId),
          isNull(tripOffers.response),
        ),
      )
      .returning({ tripId: tripOffers.tripId })
    if (!rejected) throw new ForbiddenException('This request is not open for you any more')
    await this.redis.del(missedKey(driverId))
    this.realtime.toUser(driverId, REALTIME_EVENTS.offerWithdrawn, { tripId })
    await this.scheduleCheck(tripId, new Date())
  }

  /**
   * Marks offers whose time is up as expired and counts the miss against each driver;
   * three misses in a row take the driver offline. Returns how many offers are still open.
   */
  async expireOffers(tripId: string): Promise<number> {
    const expired = await this.db
      .update(tripOffers)
      .set({ response: 'expired', respondedAt: new Date() })
      .where(
        and(
          eq(tripOffers.tripId, tripId),
          isNull(tripOffers.response),
          lte(tripOffers.expiresAt, new Date()),
        ),
      )
      .returning({ driverId: tripOffers.driverId })

    for (const { driverId } of expired) {
      this.realtime.toUser(driverId, REALTIME_EVENTS.offerWithdrawn, { tripId })
      const missed = await this.redis
        .multi()
        .incr(missedKey(driverId))
        .expire(missedKey(driverId), 3600)
        .exec()
      const inARow = Number(missed?.[0]?.[1] ?? 0)
      if (inARow >= MISSED_OFFERS_LIMIT) await this.forceOffline(driverId)
    }

    const [open] = await this.db
      .select({ total: count() })
      .from(tripOffers)
      .where(and(eq(tripOffers.tripId, tripId), isNull(tripOffers.response)))
    return open?.total ?? 0
  }

  /** Every copy of the trip's offers that is open for this driver right now. */
  async openOffersFor(
    driverId: string,
  ): Promise<{ tripId: string; distanceMeters: number; expiresAt: Date }[]> {
    return this.db
      .select({
        tripId: tripOffers.tripId,
        distanceMeters: tripOffers.distanceMeters,
        expiresAt: tripOffers.expiresAt,
      })
      .from(tripOffers)
      .where(
        and(
          eq(tripOffers.driverId, driverId),
          isNull(tripOffers.response),
          gt(tripOffers.expiresAt, new Date()),
        ),
      )
  }

  toOffer(trip: Trip, distanceMeters: number, expiresAt: Date): TripOffer {
    return {
      trip,
      distanceToPickupMeters: distanceMeters,
      pickupEtaMinutes: pickupEtaMinutes(distanceMeters),
      driverEarningsPoisha: driverEarnings(
        trip.fare.total,
        this.config.get('PLATFORM_COMMISSION_BPS', { infer: true }),
      ),
      expiresAt: expiresAt.toISOString(),
      // Phone clocks in the field are often minutes off; the app counts down from this.
      secondsLeft: Math.max(0, Math.round((expiresAt.getTime() - Date.now()) / 1000)),
    }
  }

  /** Acceptance and cancellation over the last 30 days. */
  async statsFor(driverId: string): Promise<DriverStats> {
    const since = new Date(Date.now() - 30 * 86_400_000)
    const [offers] = await this.db
      .select({
        offers: sql<number>`count(*) filter (where ${tripOffers.response} is distinct from 'withdrawn')::int`,
        accepted: sql<number>`count(*) filter (where ${tripOffers.response} = 'accepted')::int`,
        rejected: sql<number>`count(*) filter (where ${tripOffers.response} = 'rejected')::int`,
        expired: sql<number>`count(*) filter (where ${tripOffers.response} = 'expired')::int`,
      })
      .from(tripOffers)
      .where(and(eq(tripOffers.driverId, driverId), gte(tripOffers.offeredAt, since)))
    const [cancelled] = await this.db
      .select({ total: count() })
      .from(tripEvents)
      .where(
        and(
          eq(tripEvents.actorId, driverId),
          eq(tripEvents.toStatus, 'cancelled'),
          gte(tripEvents.createdAt, since),
        ),
      )
    const stats = offers ?? { offers: 0, accepted: 0, rejected: 0, expired: 0 }
    return {
      ...stats,
      acceptanceRate: stats.offers ? stats.accepted / stats.offers : null,
      cancellationRate: stats.accepted ? (cancelled?.total ?? 0) / stats.accepted : null,
    }
  }

  private async forceOffline(driverId: string): Promise<void> {
    await this.redis.del(missedKey(driverId))
    await this.location.pause(driverId)
    this.realtime.toUser(driverId, REALTIME_EVENTS.forcedOffline, { reason: 'missed_offers' })
    await this.push.notifyUsers([driverId], (language) => FORCED_OFFLINE_TEXT[language])
    this.logger.log(`Driver ${driverId} taken offline after ${MISSED_OFFERS_LIMIT} missed offers`)
  }

  private async scheduleCheck(tripId: string, at: Date): Promise<void> {
    await this.outbox.add(this.db, OFFER_CHECK, tripId, { tripId }, at)
  }
}

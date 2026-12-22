import { MetricsService } from '../../infrastructure/metrics/metrics.service.js'
import { randomInt, timingSafeEqual } from 'node:crypto'
import type { OnModuleInit } from '@nestjs/common'
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { REALTIME_EVENTS } from '@choloo/types'
import type {
  ListTripsQuery,
  QuoteTripInput,
  TripQuote,
  MyTripsQuery,
  RateTripInput,
  RequestTripInput,
  Trip,
  TripOffer,
  TripStop,
  PaymentMethod,
  TripStatus,
} from '@choloo/types'
import { and, desc, eq, inArray, isNull, lt } from 'drizzle-orm'
import { routeMeters } from '../../common/geo/haversine.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { Redis } from 'ioredis'
import { isUniqueViolation } from '../../common/database/errors.js'
import { DATABASE, READ_DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import {
  payments,
  promos,
  ratings,
  tripEvents,
  tripStops,
  trips,
} from '../../infrastructure/database/schema.js'
import type { AuthUser } from '../auth/auth.types.js'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import type { OutboxEvent } from '../../infrastructure/outbox/outbox.service.js'
import { AuditService } from '../audit/audit.service.js'
import { DispatchService, OFFER_CHECK } from '../dispatch/dispatch.service.js'
import { REDISPATCH_FOR_MS } from '../dispatch/domain/offer-terms.js'
import { LocationService } from '../location/location.service.js'
import { QuestsService } from '../quests/quests.service.js'
import { PromoService } from '../wallet/promo.service.js'
import { WalletService } from '../wallet/wallet.service.js'
import { PushService } from '../notifications/push.service.js'
import { tripStatusText } from '../notifications/trip-messages.js'
import { RealtimeService } from '../realtime/realtime.service.js'
import { PricingService } from '../pricing/pricing.service.js'
import { UsersService } from '../users/users.service.js'
import {
  ACTIVE_TRIP_STATUSES,
  InvalidTripTransitionError,
  assertCanTransition,
} from './domain/trip-state-machine.js'
import { toTrip } from './trips.mapper.js'

type TripRow = typeof trips.$inferSelect
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

/** Timestamp column to fill when a trip reaches a status. */
const STATUS_TIMESTAMP: Partial<Record<TripStatus, 'acceptedAt' | 'completedAt' | 'cancelledAt'>> =
  {
    accepted: 'acceptedAt',
    completed: 'completedAt',
    cancelled: 'cancelledAt',
  }

@Injectable()
export class TripsService implements OnModuleInit {
  private readonly logger = new Logger(TripsService.name)

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly pricing: PricingService,
    private readonly dispatch: DispatchService,
    private readonly users: UsersService,
    private readonly realtime: RealtimeService,
    private readonly push: PushService,
    private readonly location: LocationService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly config: ConfigService<Env, true>,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly wallet: WalletService,
    private readonly promos: PromoService,
    private readonly quests: QuestsService,
    /** History and admin lists may be a few seconds old: read them from the replica. */
    @Inject(READ_DATABASE) private readonly reader: Database,
    private readonly metrics: MetricsService,
  ) {}

  onModuleInit(): void {
    this.outbox.register<TripRequestedEvent>(TOPICS.requested, (event) => this.onRequested(event))
    this.outbox.register<TripStatusChangedEvent>(TOPICS.statusChanged, (event) =>
      this.onStatusChanged(event),
    )
    this.outbox.register<{ tripId: string }>(OFFER_CHECK, ({ payload }) =>
      this.onOfferCheck(payload.tripId),
    )
  }

  /**
   * `scheduledRideId` is set when a booked-ahead ride is being dispatched; the column is
   * unique, so a retried dispatch can't create a second trip.
   */
  async requestTrip(
    riderId: string,
    input: RequestTripInput,
    options: { scheduledRideId?: string } = {},
  ): Promise<Trip> {
    const [active] = await this.db
      .select({ id: trips.id })
      .from(trips)
      .where(and(eq(trips.riderId, riderId), inArray(trips.status, [...ACTIVE_TRIP_STATUSES])))
      .limit(1)
    if (active) throw new ConflictException('You already have a trip in progress')

    this.assertPaymentMethodAvailable(input.paymentMethod)
    // The fare covers the whole route, stops included.
    const distanceMeters = Math.round(routeMeters([input.pickup, ...input.stops, input.dropoff]))
    const fare = this.pricing.quote(input.vehicleType, distanceMeters)

    const row = await this.db
      .transaction(async (tx) => {
        const [created] = await tx
          .insert(trips)
          .values({
            riderId,
            vehicleType: input.vehicleType,
            pickupAddress: input.pickup.address,
            pickupPoint: { x: input.pickup.lng, y: input.pickup.lat },
            dropoffAddress: input.dropoff.address,
            dropoffPoint: { x: input.dropoff.lng, y: input.dropoff.lat },
            quotedFarePoisha: fare.total,
            fareBreakdown: fare,
            paymentMethod: input.paymentMethod,
            useCredit: input.useCredit,
            distanceMeters,
            scheduledRideId: options.scheduledRideId ?? null,
          })
          .returning()
        if (!created) throw new Error('Insert returned no trip')
        if (input.stops.length > 0) {
          await tx.insert(tripStops).values(
            input.stops.map((stop, index) => ({
              tripId: created.id,
              position: index + 1,
              address: stop.address,
              point: { x: stop.lng, y: stop.lat },
            })),
          )
        }
        if (input.promoCode) {
          // Refuses (422) and rolls the booking back if the code can't be used.
          const held = await this.promos.reserve(tx, riderId, created, input.promoCode)
          created.promoId = held.promoId
          created.discountPoisha = held.discountPoisha
        }
        await tx
          .insert(tripEvents)
          .values({ tripId: created.id, toStatus: 'requested', actorId: riderId })
        const event: TripRequestedEvent = { tripId: created.id, riderId }
        await this.outbox.add(tx, TOPICS.requested, created.id, event)
        return created
      })
      .catch((error: unknown) => {
        // The one-active-trip-per-rider index caught a simultaneous second request.
        if (isUniqueViolation(error, 'trips_one_active_per_rider_idx')) {
          throw new ConflictException('You already have a trip in progress')
        }
        throw error
      })

    this.outbox.nudge()
    this.metrics.tripsRequested.inc({ vehicle_type: row.vehicleType })
    const [trip] = await this.hydrate([row])
    if (!trip) throw new Error('Trip vanished after creation')
    return trip
  }

  /** Newest first. For the admin panel. */
  async listRecent(query: ListTripsQuery): Promise<Trip[]> {
    const rows = await this.reader
      .select()
      .from(trips)
      .where(query.status ? eq(trips.status, query.status) : undefined)
      .orderBy(desc(trips.requestedAt))
      .limit(query.limit)
    return this.hydrate(rows)
  }

  /** The signed-in rider's or driver's trips, newest first, 20 per page. */
  async listMine(user: AuthUser, query: MyTripsQuery): Promise<Trip[]> {
    const owner = user.role === 'driver' ? trips.driverId : trips.riderId
    const rows = await this.reader
      .select()
      .from(trips)
      .where(
        and(
          eq(owner, user.id),
          query.before ? lt(trips.requestedAt, new Date(query.before)) : undefined,
        ),
      )
      .orderBy(desc(trips.requestedAt))
      .limit(query.limit)
    return this.hydrate(rows)
  }

  /** The trip the user is in right now, if any. Apps call this on start-up. */
  async findActive(user: AuthUser): Promise<Trip | null> {
    const owner = user.role === 'driver' ? trips.driverId : trips.riderId
    const [row] = await this.db
      .select()
      .from(trips)
      .where(and(eq(owner, user.id), inArray(trips.status, [...ACTIVE_TRIP_STATUSES])))
      .orderBy(desc(trips.requestedAt))
      .limit(1)
    if (!row) return null
    return (await this.hydrate([row]))[0] ?? null
  }

  /** Open trips this driver was offered and that nobody has taken yet. */
  async listOffers(driver: AuthUser): Promise<TripOffer[]> {
    const open = await this.dispatch.openOffersFor(driver.id)
    if (open.length === 0) return []
    const rows = await this.db
      .select()
      .from(trips)
      .where(
        and(
          inArray(
            trips.id,
            open.map((offer) => offer.tripId),
          ),
          eq(trips.status, 'requested'),
        ),
      )
    const byId = new Map(open.map((offer) => [offer.tripId, offer]))
    return (await this.hydrate(rows)).flatMap((trip) => {
      const offer = byId.get(trip.id)
      return offer ? [this.dispatch.toOffer(trip, offer.distanceMeters, offer.expiresAt)] : []
    })
  }

  /** The driver turns an offer down. */
  async reject(tripId: string, driver: AuthUser): Promise<void> {
    await this.dispatch.reject(tripId, driver.id)
    this.outbox.nudge()
  }

  /** The rider's 4-digit pickup PIN, while the driver is on the way or waiting. */
  async pickupPin(tripId: string, rider: AuthUser): Promise<{ pin: string }> {
    const row = await this.findRow(tripId)
    if (row.riderId !== rider.id) throw new NotFoundException('Trip not found')
    if (!row.pickupPin || !['accepted', 'driver_arrived'].includes(row.status)) {
      throw new ConflictException('There is no pickup PIN for this trip now')
    }
    return { pin: row.pickupPin }
  }

  /** The rider rates the driver of a completed trip. One rating per trip. */
  async rate(tripId: string, rider: AuthUser, input: RateTripInput): Promise<Trip> {
    const row = await this.findRow(tripId)
    if (row.riderId !== rider.id) throw new NotFoundException('Trip not found')
    if (row.status !== 'completed' || !row.driverId) {
      throw new ConflictException('You can rate a trip only after it is completed')
    }
    const inserted = await this.db
      .insert(ratings)
      .values({
        tripId,
        raterId: rider.id,
        rateeId: row.driverId,
        score: input.score,
        comment: input.comment ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: ratings.id })
    if (inserted.length === 0) throw new ConflictException('You already rated this trip')
    return (await this.hydrate([row]))[0] as Trip
  }

  async getTrip(tripId: string, user: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    const isParticipant = row.riderId === user.id || row.driverId === user.id
    // "Not found" rather than "forbidden", so trip ids cannot be probed.
    if (!isParticipant && user.role !== 'admin') throw new NotFoundException('Trip not found')
    return (await this.hydrate([row]))[0] as Trip
  }

  /** A driver takes an open trip. Only the first driver to accept wins. */
  async accept(tripId: string, driver: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    await this.assertApprovedDriverFor(driver.id, row)
    const [busy] = await this.db
      .select({ id: trips.id })
      .from(trips)
      .where(
        and(
          eq(trips.driverId, driver.id),
          inArray(trips.status, ['accepted', 'driver_arrived', 'in_progress']),
        ),
      )
      .limit(1)
    if (busy) throw new ConflictException('Finish your current trip first')
    return this.moveTo(
      row,
      'accepted',
      driver.id,
      { driverId: driver.id, pickupPin: String(randomInt(0, 10_000)).padStart(4, '0') },
      // Only a driver holding an open offer may take the trip.
      (tx) => this.dispatch.claimOffer(tx, row.id, driver.id),
    )
  }

  async markDriverArrived(tripId: string, driver: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    this.assertAssignedDriver(row, driver)
    const trip = await this.moveTo(row, 'driver_arrived', driver.id)
    await this.location
      .checkArrival(driver.id, row.id, { lat: row.pickupPoint.y, lng: row.pickupPoint.x })
      .catch(() => undefined)
    return trip
  }

  /**
   * The driver starts the ride with the PIN the rider tells them, so nobody drives off
   * with the wrong passenger. Five wrong tries lock it for ten minutes.
   */
  async start(tripId: string, driver: AuthUser, pin: string): Promise<Trip> {
    const row = await this.findRow(tripId)
    this.assertAssignedDriver(row, driver)
    const failsKey = `trips:pin-fails:${row.id}`
    if (Number(await this.redis.get(failsKey)) >= 5) {
      throw new HttpException(
        'Too many wrong PINs. Ask the rider and try again in a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }
    const expected = Buffer.from(row.pickupPin ?? '----')
    const given = Buffer.from(pin.padEnd(4).slice(0, 4))
    if (!row.pickupPin || !timingSafeEqual(expected, given)) {
      await this.redis.multi().incr(failsKey).expire(failsKey, 600).exec()
      throw new UnprocessableEntityException(
        'Wrong PIN. Ask the rider for the 4-digit PIN in their app.',
      )
    }
    const trip = await this.moveTo(row, 'in_progress', driver.id)
    await this.location.resetTrack(row.id).catch(() => undefined)
    return trip
  }

  async complete(tripId: string, driver: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    this.assertAssignedDriver(row, driver)
    // Promo, credit, referral rewards and quest progress: exactly once, with the status change.
    const trip = await this.moveTo(row, 'completed', driver.id, {}, async (tx) => {
      await this.wallet.settleAtCompletion(tx, row)
      await this.quests.recordRide(tx, row)
    })
    // Review only, after the fact: never blocks a ride from completing.
    await this.location.finishTrack(driver.id, row.id, row.distanceMeters).catch(() => undefined)
    return trip
  }

  /** During the ride the driver marks each stop, in order. */
  async stopArrived(tripId: string, driver: AuthUser, position: number): Promise<Trip> {
    const row = await this.findRow(tripId)
    this.assertAssignedDriver(row, driver)
    if (row.status !== 'in_progress')
      throw new ConflictException('Stops are marked during the ride')
    const stops = await this.db
      .select()
      .from(tripStops)
      .where(eq(tripStops.tripId, tripId))
      .orderBy(tripStops.position)
    const stop = stops.find((s) => s.position === position)
    if (!stop) throw new NotFoundException('No such stop')
    if (stops.some((s) => s.position < position && !s.arrivedAt)) {
      throw new ConflictException('Mark the earlier stops first')
    }
    if (!stop.arrivedAt) {
      await this.db
        .update(tripStops)
        .set({ arrivedAt: new Date() })
        .where(and(eq(tripStops.id, stop.id), isNull(tripStops.arrivedAt)))
      await this.republish(tripId)
    }
    const trip = await this.currentTrip(tripId)
    if (!trip) throw new NotFoundException('Trip not found')
    return trip
  }

  /** The fare before booking, with what a promo code would take off and the rider's credit. */
  async quote(rider: AuthUser, input: QuoteTripInput): Promise<TripQuote> {
    const distanceMeters = Math.round(routeMeters([input.pickup, ...input.stops, input.dropoff]))
    const fare = this.pricing.quote(input.vehicleType, distanceMeters)
    const [promo, creditBalancePoisha] = await Promise.all([
      input.promoCode
        ? this.promos.check(rider.id, input.promoCode, fare.total, input.vehicleType)
        : Promise.resolve(null),
      this.wallet.balance(rider.id),
    ])
    return { fare, promo, creditBalancePoisha }
  }

  async cancel(tripId: string, user: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    if (row.riderId !== user.id && row.driverId !== user.id) {
      throw new NotFoundException('Trip not found')
    }
    return this.moveTo(row, 'cancelled', user.id)
  }

  /** An admin cancels someone else's trip. Both apps hear about it as usual. */
  async adminCancel(tripId: string, admin: AuthUser, reason: string): Promise<Trip> {
    const row = await this.findRow(tripId)
    const trip = await this.moveTo(row, 'cancelled', admin.id)
    await this.audit.record({
      actorId: admin.id,
      action: 'trip.cancelled',
      targetType: 'trip',
      targetId: trip.id,
      details: { reason, previousStatus: row.status },
    })
    return trip
  }

  /**
   * Changes the status only if nobody changed it since we read it
   * (the `WHERE status = from` check), and records the change in trip_events.
   */
  private async moveTo(
    row: TripRow,
    to: TripStatus,
    actorId: string,
    extra: Partial<Pick<TripRow, 'driverId' | 'pickupPin'>> = {},
    /** Runs first inside the same transaction; throwing aborts the change. */
    guard?: (tx: Tx) => Promise<void>,
  ): Promise<Trip> {
    try {
      assertCanTransition(row.status, to)
    } catch (error) {
      if (error instanceof InvalidTripTransitionError) throw new ConflictException(error.message)
      throw error
    }
    const timestampColumn = STATUS_TIMESTAMP[to]

    const updated = await this.db.transaction(async (tx) => {
      if (guard) await guard(tx)
      const [next] = await tx
        .update(trips)
        .set({ status: to, ...extra, ...(timestampColumn && { [timestampColumn]: new Date() }) })
        .where(and(eq(trips.id, row.id), eq(trips.status, row.status)))
        .returning()
      if (!next) return null
      await tx
        .insert(tripEvents)
        .values({ tripId: row.id, fromStatus: row.status, toStatus: to, actorId })
      const event: TripStatusChangedEvent = {
        tripId: row.id,
        riderId: next.riderId,
        driverId: next.driverId,
        from: row.status,
        to,
        actorId,
      }
      await this.outbox.add(tx, TOPICS.statusChanged, row.id, event)
      if (to === 'cancelled') {
        await this.dispatch.withdrawOpenOffers(tx, row.id)
        // The rider gets the promo use back.
        await this.promos.release(tx, row.id)
      }
      // Payments reacts to this (cash is recorded as paid).
      if (to === 'completed')
        await this.outbox.add(tx, 'trip.completed', row.id, { tripId: row.id })
      return next
    })

    if (!updated) throw new ConflictException('The trip changed meanwhile; refresh and try again')
    this.outbox.nudge()
    this.metrics.tripTransitions.inc({ status: to })
    const [trip] = await this.hydrate([updated])
    if (!trip) throw new Error('Trip vanished after update')
    return trip
  }

  // ---- Outbox handlers. They may run more than once, so each step is safe to repeat.

  private async onRequested({ payload }: OutboxEvent<TripRequestedEvent>): Promise<void> {
    const trip = await this.currentTrip(payload.tripId)
    if (!trip) return
    this.publish(trip, payload.riderId, 'requested')
    // Only offer a trip that is still open (it may have been cancelled meanwhile).
    if (trip.status === 'requested') await this.dispatch.offerTrip(trip)
  }

  private async onStatusChanged({ payload }: OutboxEvent<TripStatusChangedEvent>): Promise<void> {
    const { tripId, riderId, driverId, from, to, actorId } = payload
    if (to === 'accepted' && driverId) {
      await this.location.startFollowing(driverId, tripId, riderId)
      await this.dispatch.notifyWithdrawn(tripId, driverId)
      // The rider (and only the rider) gets the pickup PIN.
      const [row] = await this.db
        .select({ pin: trips.pickupPin })
        .from(trips)
        .where(eq(trips.id, tripId))
      if (row?.pin)
        this.realtime.toUser(riderId, REALTIME_EVENTS.pickupPin, { tripId, pin: row.pin })
    }
    if (to === 'cancelled' && from === 'requested') await this.dispatch.notifyWithdrawn(tripId)
    if ((to === 'completed' || to === 'cancelled') && driverId) {
      await this.location.stopFollowing(driverId)
    }
    const trip = await this.currentTrip(tripId)
    if (trip) this.publish(trip, actorId, to)
  }

  /** Sends the trip as it is now to its rider and driver (e.g. after a payment). */
  async republish(tripId: string): Promise<void> {
    const trip = await this.currentTrip(tripId)
    if (!trip) return
    const participants = [trip.riderId, ...(trip.driverId ? [trip.driverId] : [])]
    this.realtime.toUsers(participants, REALTIME_EVENTS.tripUpdated, trip)
  }

  private assertPaymentMethodAvailable(method: PaymentMethod): void {
    const env = <K extends keyof Env>(key: K) => this.config.get(key, { infer: true })
    const available =
      method === 'cash' ||
      (method === 'bkash' && Boolean(env('BKASH_APP_KEY') && env('BKASH_BASE_URL'))) ||
      (method === 'card' && Boolean(env('SSLCOMMERZ_STORE_ID')))
    if (!available) {
      throw new UnprocessableEntityException(
        method === 'nagad'
          ? 'Nagad is coming soon; please choose another way to pay'
          : `${method} payments are not available right now`,
      )
    }
  }

  /** An offer round ran out (or was rejected): expire what's late, then offer again if needed. */
  private async onOfferCheck(tripId: string): Promise<void> {
    const stillOpen = await this.dispatch.expireOffers(tripId)
    const trip = await this.currentTrip(tripId)
    if (!trip || trip.status !== 'requested' || stillOpen > 0) return
    if (Date.now() - Date.parse(trip.requestedAt) > REDISPATCH_FOR_MS) return
    await this.dispatch.offerTrip(trip)
  }

  private async currentTrip(tripId: string): Promise<Trip | null> {
    const [row] = await this.db.select().from(trips).where(eq(trips.id, tripId)).limit(1)
    return row ? ((await this.hydrate([row]))[0] ?? null) : null
  }

  /**
   * Tells the rider and driver apps, live, that the trip changed, and pushes a
   * notification to whoever did not make the change themselves.
   */
  private publish(trip: Trip, actorId: string, status: TripStatus): void {
    const participants = [trip.riderId, ...(trip.driverId ? [trip.driverId] : [])]
    this.realtime.toUsers(participants, REALTIME_EVENTS.tripUpdated, trip)

    for (const userId of participants.filter((id) => id !== actorId)) {
      const audience = userId === trip.riderId ? 'rider' : 'driver'
      void this.push.notifyUsers(
        [userId],
        (language) => tripStatusText(status, audience, language),
        { tripId: trip.id, kind: 'trip', status },
      )
    }
  }

  /** Adds the driver's profile and the rider's rating to trip rows. */
  private async hydrate(rows: TripRow[]): Promise<Trip[]> {
    if (rows.length === 0) return []
    const driverIds = [...new Set(rows.flatMap((row) => (row.driverId ? [row.driverId] : [])))]
    const completedIds = rows.filter((row) => row.status === 'completed').map((row) => row.id)

    const tripIds = rows.map((row) => row.id)
    const promoIds = [...new Set(rows.flatMap((row) => (row.promoId ? [row.promoId] : [])))]
    const [drivers, given, latestPayments, promoCodes, stopRows] = await Promise.all([
      this.users.findDriverSummaries(driverIds),
      completedIds.length
        ? this.db
            .select({ tripId: ratings.tripId, score: ratings.score })
            .from(ratings)
            .where(inArray(ratings.tripId, completedIds))
        : [],
      // The newest payment of each trip.
      this.db
        .selectDistinctOn([payments.tripId], {
          tripId: payments.tripId,
          id: payments.id,
          method: payments.method,
          status: payments.status,
          amountPoisha: payments.amountPoisha,
          refundedPoisha: payments.refundedPoisha,
        })
        .from(payments)
        .where(inArray(payments.tripId, tripIds))
        .orderBy(payments.tripId, desc(payments.createdAt)),
      promoIds.length
        ? this.db
            .select({ id: promos.id, code: promos.code })
            .from(promos)
            .where(inArray(promos.id, promoIds))
        : [],
      this.db
        .select()
        .from(tripStops)
        .where(inArray(tripStops.tripId, tripIds))
        .orderBy(tripStops.position),
    ])
    const stopsByTrip = new Map<string, TripStop[]>()
    for (const stop of stopRows) {
      const list = stopsByTrip.get(stop.tripId) ?? []
      list.push({
        position: stop.position,
        address: stop.address,
        lat: stop.point.y,
        lng: stop.point.x,
        arrivedAt: stop.arrivedAt?.toISOString() ?? null,
      })
      stopsByTrip.set(stop.tripId, list)
    }
    const codeByPromo = new Map(promoCodes.map((promo) => [promo.id, promo.code]))
    const paymentByTrip = new Map(latestPayments.map(({ tripId, ...payment }) => [tripId, payment]))
    const scoreByTrip = new Map(given.map((rating) => [rating.tripId, rating.score]))
    return rows.map((row) =>
      toTrip(row, {
        driver: row.driverId ? (drivers.get(row.driverId) ?? null) : null,
        riderRating: scoreByTrip.get(row.id) ?? null,
        payment: paymentByTrip.get(row.id) ?? null,
        promoCode: row.promoId ? (codeByPromo.get(row.promoId) ?? null) : null,
        stops: stopsByTrip.get(row.id) ?? [],
      }),
    )
  }

  private async findRow(tripId: string): Promise<TripRow> {
    const [row] = await this.db.select().from(trips).where(eq(trips.id, tripId)).limit(1)
    if (!row) throw new NotFoundException('Trip not found')
    return row
  }

  private assertAssignedDriver(row: TripRow, driver: AuthUser): void {
    if (row.driverId !== driver.id) throw new NotFoundException('Trip not found')
  }

  private async assertApprovedDriverFor(driverId: string, row: TripRow): Promise<void> {
    const vehicleType = await this.users.findApprovedDriverVehicle(driverId)
    if (!vehicleType) throw new ForbiddenException('Your driver account is not approved yet')
    if (vehicleType !== row.vehicleType) {
      throw new ForbiddenException(`This trip needs a ${row.vehicleType}`)
    }
  }
}

const TOPICS = {
  requested: 'trip.requested',
  statusChanged: 'trip.status_changed',
} as const

interface TripRequestedEvent {
  tripId: string
  riderId: string
}

interface TripStatusChangedEvent {
  tripId: string
  riderId: string
  driverId: string | null
  from: TripStatus
  to: TripStatus
  actorId: string
}

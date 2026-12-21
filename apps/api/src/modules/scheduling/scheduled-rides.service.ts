import type { OnModuleInit } from '@nestjs/common'
import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import {
  MAX_UPCOMING_SCHEDULED,
  RequestTripSchema,
  SCHEDULE_DISPATCH_LEAD_MINUTES,
  SCHEDULE_MAX_DAYS,
  SCHEDULE_MIN_LEAD_MINUTES,
} from '@choloo/types'
import type { RequestTripInput, ScheduleRideInput, ScheduledRide } from '@choloo/types'
import { and, count, desc, eq, isNull } from 'drizzle-orm'
import { isUniqueViolation } from '../../common/database/errors.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { scheduledRides, trips } from '../../infrastructure/database/schema.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PushService } from '../notifications/push.service.js'
import { TripsService } from '../trips/trips.service.js'
import { dispatchedText, failedText, promoDroppedText } from './scheduling-texts.js'

const RIDE_DUE = 'ride.scheduled_due'
type Row = typeof scheduledRides.$inferSelect

/**
 * Rides booked ahead. A delayed outbox event fires shortly before pickup time and sends a
 * normal trip request. The trip's `scheduled_ride_id` is unique, so a retried or repeated
 * event can never create two trips for one booking.
 */
@Injectable()
export class ScheduledRidesService implements OnModuleInit {
  private readonly logger = new Logger(ScheduledRidesService.name)

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly outbox: OutboxService,
    private readonly trips: TripsService,
    private readonly push: PushService,
  ) {}

  onModuleInit(): void {
    this.outbox.register<{ scheduledRideId: string }>(RIDE_DUE, ({ payload }) =>
      this.dispatch(payload.scheduledRideId),
    )
  }

  async schedule(rider: AuthUser, input: ScheduleRideInput): Promise<ScheduledRide> {
    const when = new Date(input.scheduledFor)
    const minutesAhead = (when.getTime() - Date.now()) / 60_000
    if (minutesAhead < SCHEDULE_MIN_LEAD_MINUTES) {
      throw new UnprocessableEntityException(
        `Book at least ${SCHEDULE_MIN_LEAD_MINUTES} minutes ahead`,
      )
    }
    if (minutesAhead > SCHEDULE_MAX_DAYS * 24 * 60) {
      throw new UnprocessableEntityException(`Book at most ${SCHEDULE_MAX_DAYS} days ahead`)
    }
    const { scheduledFor: _when, ...request } = input
    // Same checks a live booking gets now, so the rider hears about a bad code today, not at 7 am.
    const quote = await this.trips.quote(rider, request)
    if (quote.promo && 'problem' in quote.promo) {
      throw new UnprocessableEntityException({
        message: 'This promo code cannot be used',
        problem: quote.promo.problem,
      })
    }

    const row = await this.db.transaction(async (tx) => {
      const [{ upcoming } = { upcoming: 0 }] = await tx
        .select({ upcoming: count() })
        .from(scheduledRides)
        .where(and(eq(scheduledRides.riderId, rider.id), eq(scheduledRides.status, 'scheduled')))
      if (upcoming >= MAX_UPCOMING_SCHEDULED) {
        throw new ConflictException(`You can have ${MAX_UPCOMING_SCHEDULED} booked rides at a time`)
      }
      const [created] = await tx
        .insert(scheduledRides)
        .values({
          riderId: rider.id,
          request: request as unknown as Record<string, unknown>,
          scheduledFor: when,
          estimatedFarePoisha: quote.fare.total,
        })
        .returning()
      const due = new Date(when.getTime() - SCHEDULE_DISPATCH_LEAD_MINUTES * 60_000)
      await this.outbox.add(tx, RIDE_DUE, created!.id, { scheduledRideId: created!.id }, due)
      return created!
    })
    return toView(row)
  }

  async list(rider: AuthUser): Promise<ScheduledRide[]> {
    const rows = await this.db
      .select()
      .from(scheduledRides)
      .where(eq(scheduledRides.riderId, rider.id))
      .orderBy(desc(scheduledRides.scheduledFor))
      .limit(20)
    return rows.map(toView)
  }

  async cancel(rider: AuthUser, id: string): Promise<ScheduledRide> {
    const [row] = await this.db
      .update(scheduledRides)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(
        and(
          eq(scheduledRides.id, id),
          eq(scheduledRides.riderId, rider.id),
          eq(scheduledRides.status, 'scheduled'),
        ),
      )
      .returning()
    if (row) return toView(row)
    const [exists] = await this.db
      .select({ status: scheduledRides.status })
      .from(scheduledRides)
      .where(and(eq(scheduledRides.id, id), eq(scheduledRides.riderId, rider.id)))
    if (!exists) throw new NotFoundException('Booking not found')
    throw new ConflictException(
      exists.status === 'dispatched'
        ? 'Drivers are already being found: cancel the ride itself'
        : `This booking is ${exists.status}`,
    )
  }

  /** Runs from the outbox shortly before pickup time. Safe to run more than once. */
  private async dispatch(id: string): Promise<void> {
    // Claim the booking; a cancel at the same moment wins or loses cleanly.
    const [claimed] = await this.db
      .update(scheduledRides)
      .set({ status: 'dispatched', updatedAt: new Date() })
      .where(and(eq(scheduledRides.id, id), eq(scheduledRides.status, 'scheduled')))
      .returning()
    let row: Row | undefined = claimed
    if (!row) {
      // A retry after a crash between the claim and the trip insert: carry on.
      const [unfinished] = await this.db
        .select()
        .from(scheduledRides)
        .where(
          and(
            eq(scheduledRides.id, id),
            eq(scheduledRides.status, 'dispatched'),
            isNull(scheduledRides.tripId),
          ),
        )
      row = unfinished
    }
    if (!row) return
    if (await this.linkExistingTrip(row.id)) return

    const request = RequestTripSchema.parse(row.request)
    try {
      const trip = await this.book(row, request)
      await this.finish(row.id, { tripId: trip.id })
      await this.push.notifyUsers([row.riderId], dispatchedText, {
        tripId: trip.id,
        kind: 'scheduled',
      })
    } catch (error) {
      if (isUniqueViolation(error, 'trips_scheduled_ride_id_unique')) {
        await this.linkExistingTrip(row.id)
        return
      }
      if (error instanceof HttpException && error.getStatus() < 500) {
        const reason = error.message
        await this.finish(row.id, { status: 'failed', failureReason: reason })
        this.logger.warn(`Scheduled ride ${row.id} could not be dispatched: ${reason}`)
        await this.push.notifyUsers([row.riderId], failedText, { kind: 'scheduled' })
        return
      }
      throw error // database or network trouble: the outbox retries
    }
  }

  /** Books the trip; if only the promo code stopped working, books without it. */
  private async book(row: Row, request: RequestTripInput) {
    try {
      return await this.trips.requestTrip(row.riderId, request, { scheduledRideId: row.id })
    } catch (error) {
      const promoProblem =
        request.promoCode &&
        error instanceof UnprocessableEntityException &&
        'problem' in Object(error.getResponse())
      if (!promoProblem) throw error
      const { promoCode: _dropped, ...rest } = request
      const trip = await this.trips.requestTrip(
        row.riderId,
        { ...rest },
        { scheduledRideId: row.id },
      )
      await this.push.notifyUsers([row.riderId], promoDroppedText, {
        tripId: trip.id,
        kind: 'scheduled',
      })
      return trip
    }
  }

  private async linkExistingTrip(id: string): Promise<boolean> {
    const [trip] = await this.db
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.scheduledRideId, id))
    if (trip) await this.finish(id, { tripId: trip.id })
    return Boolean(trip)
  }

  private async finish(
    id: string,
    patch: Partial<Pick<Row, 'tripId' | 'status' | 'failureReason'>>,
  ): Promise<void> {
    await this.db
      .update(scheduledRides)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(scheduledRides.id, id))
  }
}

function toView(row: Row): ScheduledRide {
  const request = row.request as unknown as RequestTripInput
  return {
    id: row.id,
    status: row.status,
    scheduledFor: row.scheduledFor.toISOString(),
    pickup: request.pickup,
    stops: request.stops ?? [],
    dropoff: request.dropoff,
    vehicleType: request.vehicleType,
    paymentMethod: request.paymentMethod,
    promoCode: request.promoCode ?? null,
    estimatedFarePoisha: row.estimatedFarePoisha,
    tripId: row.tripId,
    failureReason: row.failureReason,
    createdAt: row.createdAt.toISOString(),
  }
}

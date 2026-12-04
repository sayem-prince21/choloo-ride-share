import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import type { ListTripsQuery, RequestTripInput, Trip, TripStatus } from '@choloo/types'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { haversineMeters } from '../../common/geo/haversine.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { tripEvents, trips } from '../../infrastructure/database/schema.js'
import type { AuthUser } from '../auth/auth.types.js'
import { DispatchService } from '../dispatch/dispatch.service.js'
import { PricingService } from '../pricing/pricing.service.js'
import { UsersService } from '../users/users.service.js'
import {
  ACTIVE_TRIP_STATUSES,
  InvalidTripTransitionError,
  assertCanTransition,
} from './domain/trip-state-machine.js'
import { toTrip } from './trips.mapper.js'

type TripRow = typeof trips.$inferSelect

/** Timestamp column to fill when a trip reaches a status. */
const STATUS_TIMESTAMP: Partial<Record<TripStatus, 'acceptedAt' | 'completedAt' | 'cancelledAt'>> =
  {
    accepted: 'acceptedAt',
    completed: 'completedAt',
    cancelled: 'cancelledAt',
  }

@Injectable()
export class TripsService {
  private readonly logger = new Logger(TripsService.name)

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly pricing: PricingService,
    private readonly dispatch: DispatchService,
    private readonly users: UsersService,
  ) {}

  async requestTrip(riderId: string, input: RequestTripInput): Promise<Trip> {
    const [active] = await this.db
      .select({ id: trips.id })
      .from(trips)
      .where(and(eq(trips.riderId, riderId), inArray(trips.status, [...ACTIVE_TRIP_STATUSES])))
      .limit(1)
    if (active) throw new ConflictException('You already have a trip in progress')

    const distanceMeters = Math.round(haversineMeters(input.pickup, input.dropoff))
    const quotedFarePoisha = this.pricing.quote(input.vehicleType, distanceMeters)

    const row = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(trips)
        .values({
          riderId,
          vehicleType: input.vehicleType,
          pickupAddress: input.pickup.address,
          pickupPoint: { x: input.pickup.lng, y: input.pickup.lat },
          dropoffAddress: input.dropoff.address,
          dropoffPoint: { x: input.dropoff.lng, y: input.dropoff.lat },
          quotedFarePoisha,
          distanceMeters,
        })
        .returning()
      if (!created) throw new Error('Insert returned no trip')
      await tx
        .insert(tripEvents)
        .values({ tripId: created.id, toStatus: 'requested', actorId: riderId })
      return created
    })

    const candidates = await this.dispatch.findCandidates(input.pickup, input.vehicleType)
    this.logger.log(`Trip ${row.id}: ${candidates.length} driver(s) nearby`)

    return toTrip(row)
  }

  /** Newest first. For the admin panel. */
  async listRecent(query: ListTripsQuery): Promise<Trip[]> {
    const rows = await this.db
      .select()
      .from(trips)
      .where(query.status ? eq(trips.status, query.status) : undefined)
      .orderBy(desc(trips.requestedAt))
      .limit(query.limit)
    return rows.map(toTrip)
  }

  async getTrip(tripId: string, user: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    const isParticipant = row.riderId === user.id || row.driverId === user.id
    // "Not found" rather than "forbidden", so trip ids cannot be probed.
    if (!isParticipant && user.role !== 'admin') throw new NotFoundException('Trip not found')
    return toTrip(row)
  }

  /** A driver takes an open trip. Only the first driver to accept wins. */
  async accept(tripId: string, driver: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    await this.assertApprovedDriverFor(driver.id, row)
    return this.moveTo(row, 'accepted', driver.id, { driverId: driver.id })
  }

  async markDriverArrived(tripId: string, driver: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    this.assertAssignedDriver(row, driver)
    return this.moveTo(row, 'driver_arrived', driver.id)
  }

  async start(tripId: string, driver: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    this.assertAssignedDriver(row, driver)
    return this.moveTo(row, 'in_progress', driver.id)
  }

  async complete(tripId: string, driver: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    this.assertAssignedDriver(row, driver)
    return this.moveTo(row, 'completed', driver.id)
  }

  async cancel(tripId: string, user: AuthUser): Promise<Trip> {
    const row = await this.findRow(tripId)
    if (row.riderId !== user.id && row.driverId !== user.id) {
      throw new NotFoundException('Trip not found')
    }
    return this.moveTo(row, 'cancelled', user.id)
  }

  /**
   * Changes the status only if nobody changed it since we read it
   * (the `WHERE status = from` check), and records the change in trip_events.
   */
  private async moveTo(
    row: TripRow,
    to: TripStatus,
    actorId: string,
    extra: Partial<Pick<TripRow, 'driverId'>> = {},
  ): Promise<Trip> {
    try {
      assertCanTransition(row.status, to)
    } catch (error) {
      if (error instanceof InvalidTripTransitionError) throw new ConflictException(error.message)
      throw error
    }
    const timestampColumn = STATUS_TIMESTAMP[to]

    const updated = await this.db.transaction(async (tx) => {
      const [next] = await tx
        .update(trips)
        .set({ status: to, ...extra, ...(timestampColumn && { [timestampColumn]: new Date() }) })
        .where(and(eq(trips.id, row.id), eq(trips.status, row.status)))
        .returning()
      if (!next) return null
      await tx
        .insert(tripEvents)
        .values({ tripId: row.id, fromStatus: row.status, toStatus: to, actorId })
      return next
    })

    if (!updated) throw new ConflictException('The trip changed meanwhile; refresh and try again')
    return toTrip(updated)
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

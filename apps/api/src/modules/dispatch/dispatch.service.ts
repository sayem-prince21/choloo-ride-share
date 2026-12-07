import { Inject, Injectable, Logger } from '@nestjs/common'
import { REALTIME_EVENTS } from '@choloo/types'
import type { Coordinates, Trip, TripOffer, VehicleType } from '@choloo/types'
import { Redis } from 'ioredis'
import { haversineMeters } from '../../common/geo/haversine.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { LocationService } from '../location/location.service.js'
import { newOfferText } from '../notifications/trip-messages.js'
import { PushService } from '../notifications/push.service.js'
import { RealtimeService } from '../realtime/realtime.service.js'
import { selectCandidates } from './domain/select-candidates.js'
import type { Candidate } from './domain/select-candidates.js'

const SEARCH_RADIUS_METERS = 3000
const MAX_CANDIDATES = 5
/** An unanswered offer disappears from a driver's list after this long. */
const OFFER_TTL_SECONDS = 120

const offeredKey = (tripId: string) => `trip:offered:${tripId}`

/**
 * Finds drivers for a new trip and offers it to them.
 *
 * The trip goes to every nearby driver at once and the first to accept wins
 * (TripsService guards that). Next step: offer one driver at a time with a
 * BullMQ delayed job, and widen the radius when nobody answers.
 */
@Injectable()
export class DispatchService {
  private readonly logger = new Logger(DispatchService.name)

  constructor(
    private readonly location: LocationService,
    private readonly realtime: RealtimeService,
    private readonly push: PushService,
    @Inject(REDIS) private readonly redis: Redis,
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

  /** Sends a new trip to nearby drivers by socket and push. Returns how many were reached. */
  async offerTrip(trip: Trip): Promise<number> {
    const candidates = await this.findCandidates(trip.pickup, trip.vehicleType)
    if (candidates.length === 0) return 0

    const driverIds = candidates.map((candidate) => candidate.driverId)
    await this.redis
      .multi()
      .sadd(offeredKey(trip.id), ...driverIds)
      .expire(offeredKey(trip.id), OFFER_TTL_SECONDS * 5)
      .exec()

    for (const candidate of candidates) {
      const offer: TripOffer = { trip, distanceToPickupMeters: candidate.distanceMeters }
      this.realtime.toUser(candidate.driverId, REALTIME_EVENTS.tripOffered, offer)
      void this.push.notifyUsers(
        [candidate.driverId],
        (language) => newOfferText(language, candidate.distanceMeters),
        { tripId: trip.id, kind: 'offer' },
      )
    }
    this.logger.log(`Trip ${trip.id} offered to ${candidates.length} driver(s)`)
    return candidates.length
  }

  /** Tells the other offered drivers the trip is gone (taken or cancelled). */
  async withdrawOffer(tripId: string, exceptDriverId?: string): Promise<void> {
    const driverIds = (await this.redis.smembers(offeredKey(tripId))).filter(
      (id) => id !== exceptDriverId,
    )
    this.realtime.toUsers(driverIds, REALTIME_EVENTS.offerWithdrawn, { tripId })
    await this.redis.del(offeredKey(tripId))
  }

  /** Whether this driver was offered the trip and can still see it. */
  async wasOffered(tripId: string, driverId: string): Promise<boolean> {
    return (await this.redis.sismember(offeredKey(tripId), driverId)) === 1
  }

  distanceToPickup(driverPosition: Coordinates, trip: Trip): number {
    return haversineMeters(driverPosition, trip.pickup)
  }
}

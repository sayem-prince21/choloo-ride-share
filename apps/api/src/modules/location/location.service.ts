import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common'
import { REALTIME_EVENTS, VEHICLE_TYPES } from '@choloo/types'
import type { Coordinates, DriverLocationUpdate, VehicleType } from '@choloo/types'
import { Redis } from 'ioredis'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { RealtimeService } from '../realtime/realtime.service.js'
import { UsersService } from '../users/users.service.js'
import { haversineMeters } from '../../common/geo/haversine.js'
import { checkFix, FIX_STALE_MS, JITTER_METERS, nextHistory } from './gps-guard.js'
import type { Fix, FixHistory, GpsProblem } from './gps-guard.js'
import { GpsFlagsService } from './gps-flags.service.js'

/** A driver who has not pinged for this long is treated as offline. */
const ALIVE_TTL_SECONDS = 30

const keys = {
  /** Redis GEO set of online drivers, one per vehicle type. */
  geo: (vehicleType: VehicleType) => `drivers:geo:${vehicleType}`,
  alive: (driverId: string) => `drivers:alive:${driverId}`,
  /** The trip a driver is on, as JSON {tripId, riderId}; lets pings reach the rider without a DB query. */
  activeTrip: (driverId: string) => `drivers:active-trip:${driverId}`,
  /** Set when the system took the driver offline; pings are refused until they go online again. */
  paused: (driverId: string) => `drivers:paused:${driverId}`,
  /** The last position we accepted, for the fake-GPS speed check. */
  lastFix: (driverId: string) => `drivers:last-fix:${driverId}`,
  /** How far the driver's phone moved during a ride (meters, pings, last point). */
  track: (tripId: string) => `trips:track:${tripId}`,
}

/** Shown to the driver; the app has the Bangla versions. */
const REJECTED: Record<GpsProblem['kind'], string> = {
  mock_location: 'A fake GPS app is on. Turn it off to get rides.',
  impossible_speed: 'Your location jumped too far. Check your GPS and try again.',
  outside_service_area: 'You are outside the service area.',
}
export const HELD_MESSAGE =
  'Your account is paused for a location check. Please contact Choloo support.'

/** "Arrived" farther than this from the pickup is flagged for review. */
const ARRIVED_FAR_METERS = 500
/** A ride of at least this length whose phone moved less than this share of it is flagged. */
const NO_MOVEMENT_MIN_ROUTE_METERS = 1500
const NO_MOVEMENT_SHARE = 0.25
const NO_MOVEMENT_MIN_PINGS = 3

/** How long a forced-offline mark lasts if the driver never comes back. */
const PAUSED_TTL_SECONDS = 12 * 3600

export interface NearbyDriver {
  driverId: string
  distanceMeters: number
}

/**
 * Live driver positions. They live only in Redis — a ping every few seconds from
 * every driver would overwhelm PostgreSQL, and old positions are worthless anyway.
 */
@Injectable()
export class LocationService {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly users: UsersService,
    private readonly realtime: RealtimeService,
    private readonly gps: GpsFlagsService,
  ) {}

  async updateDriverLocation(driverId: string, update: DriverLocationUpdate): Promise<void> {
    // The phone's background GPS keeps running; without this, a driver taken offline
    // would be put straight back on the map by their next ping.
    if (await this.redis.exists(keys.paused(driverId))) {
      throw new ConflictException('You were taken offline. Tap "Go online" to get rides again.')
    }
    if (await this.gps.isHeldFast(driverId)) throw new ForbiddenException(HELD_MESSAGE)
    const vehicleType = await this.approvedVehicleType(driverId)
    const active = await this.redis.get(keys.activeTrip(driverId))
    const trip = active ? (JSON.parse(active) as { tripId: string; riderId: string }) : null

    // Fake GPS: a refused ping never reaches the map, the rider or the ride's track.
    const now = Date.now()
    const historyRaw = await this.redis.get(keys.lastFix(driverId))
    const parsed = historyRaw ? (JSON.parse(historyRaw) as Partial<FixHistory>) : null
    const history = parsed?.last && parsed.anchor ? (parsed as FixHistory) : null
    const problem = checkFix(update, history, now)
    if (problem) {
      const held = await this.gps.strike(
        driverId,
        problem.kind,
        problem.details,
        trip?.tripId ?? null,
      )
      if (held) {
        await this.goOffline(driverId)
        throw new ForbiddenException(HELD_MESSAGE)
      }
      throw new UnprocessableEntityException(REJECTED[problem.kind])
    }

    const fix: Fix = { lat: update.lat, lng: update.lng, at: now }
    await this.redis
      .multi()
      .geoadd(keys.geo(vehicleType), update.lng, update.lat, driverId)
      .set(keys.alive(driverId), '1', 'EX', ALIVE_TTL_SECONDS)
      .set(keys.lastFix(driverId), JSON.stringify(nextHistory(history, fix)), 'EX', 3600)
      .exec()

    if (trip) {
      await this.addToTrack(trip.tripId, fix)
      const { tripId, riderId } = trip
      this.realtime.toUser(riderId, REALTIME_EVENTS.driverPosition, {
        tripId,
        position: { lat: update.lat, lng: update.lng },
        at: new Date().toISOString(),
      })
    }
  }

  /** From now until the trip ends, this driver's pings are forwarded to the rider. */
  async startFollowing(driverId: string, tripId: string, riderId: string): Promise<void> {
    await this.redis.set(
      keys.activeTrip(driverId),
      JSON.stringify({ tripId, riderId }),
      'EX',
      6 * 3600,
    )
  }

  async stopFollowing(driverId: string): Promise<void> {
    await this.redis.del(keys.activeTrip(driverId))
  }

  /** The system takes the driver offline (missed offers); they must tap "Go online" to return. */
  async pause(driverId: string): Promise<void> {
    await this.goOffline(driverId)
    await this.redis.set(keys.paused(driverId), '1', 'EX', PAUSED_TTL_SECONDS)
  }

  /** The driver tapped "Go online". Not while held for fake GPS. */
  async resume(driverId: string): Promise<void> {
    if (await this.gps.isHeld(driverId)) throw new ForbiddenException(HELD_MESSAGE)
    await this.redis.del(keys.paused(driverId))
  }

  /** The ride started: from here, measure how far the phone really moves. */
  async resetTrack(tripId: string): Promise<void> {
    await this.redis.del(keys.track(tripId))
  }

  private async addToTrack(tripId: string, fix: Fix): Promise<void> {
    const raw = await this.redis.hgetall(keys.track(tripId))
    const prev = raw['lat'] ? { lat: Number(raw['lat']), lng: Number(raw['lng']) } : null
    const step = prev ? haversineMeters(prev, fix) : 0
    await this.redis
      .multi()
      .hincrbyfloat(keys.track(tripId), 'meters', step)
      .hincrby(keys.track(tripId), 'pings', 1)
      .hset(keys.track(tripId), 'lat', fix.lat, 'lng', fix.lng)
      .expire(keys.track(tripId), 12 * 3600)
      .exec()
  }

  /**
   * "Arrived at pickup": flagged (not refused: GPS among Dhaka's buildings can be off) when
   * the phone's last position is far from the pickup.
   */
  async checkArrival(driverId: string, tripId: string, pickup: Coordinates): Promise<void> {
    const raw = await this.redis.get(keys.lastFix(driverId))
    if (!raw) return
    const last = (JSON.parse(raw) as Partial<FixHistory>).last
    if (!last) return
    if (Date.now() - last.at > FIX_STALE_MS) return
    const meters = haversineMeters(last, pickup)
    if (meters > ARRIVED_FAR_METERS) {
      await this.gps.flag(driverId, 'arrived_far', { meters: Math.round(meters) }, tripId)
    }
  }

  /**
   * The ride ended: flag it for review when the phone reported positions but barely moved
   * (a made-up ride to collect a bonus). Few or no pings prove nothing (background limits).
   */
  async finishTrack(driverId: string, tripId: string, routeMeters: number): Promise<void> {
    const raw = await this.redis.hgetall(keys.track(tripId))
    await this.redis.del(keys.track(tripId))
    const pings = Number(raw['pings'] ?? 0)
    const moved = Number(raw['meters'] ?? 0)
    if (routeMeters < NO_MOVEMENT_MIN_ROUTE_METERS || pings < NO_MOVEMENT_MIN_PINGS) return
    if (moved < Math.max(routeMeters * NO_MOVEMENT_SHARE, JITTER_METERS)) {
      await this.gps.flag(
        driverId,
        'no_movement',
        { movedMeters: Math.round(moved), routeMeters, pings },
        tripId,
      )
    }
  }

  /** Last known position of an online driver, or null. */
  async getPosition(driverId: string, vehicleType: VehicleType): Promise<Coordinates | null> {
    const [position] = await this.redis.geopos(keys.geo(vehicleType), driverId)
    if (!position) return null
    return { lng: Number(position[0]), lat: Number(position[1]) }
  }

  async goOffline(driverId: string): Promise<void> {
    const pipeline = this.redis.multi().del(keys.alive(driverId))
    for (const vehicleType of VEHICLE_TYPES) pipeline.zrem(keys.geo(vehicleType), driverId)
    await pipeline.exec()
  }

  /** Online drivers near a point, closest first. */
  async findNearbyDrivers(
    center: Coordinates,
    vehicleType: VehicleType,
    radiusMeters: number,
    limit: number,
  ): Promise<NearbyDriver[]> {
    const results = (await this.redis.geosearch(
      keys.geo(vehicleType),
      'FROMLONLAT',
      center.lng,
      center.lat,
      'BYRADIUS',
      radiusMeters,
      'm',
      'ASC',
      'COUNT',
      limit,
      'WITHDIST',
    )) as [string, string][]

    if (results.length === 0) return []
    const ids = results.map(([driverId]) => driverId)
    const [alive, busy] = await Promise.all([
      this.redis.mget(ids.map(keys.alive)),
      this.redis.mget(ids.map(keys.activeTrip)),
    ])
    // Online (pinged recently) and not already on a trip.
    return results
      .filter((_, index) => alive[index] !== null && busy[index] === null)
      .map(([driverId, distance]) => ({ driverId, distanceMeters: Number(distance) }))
  }

  // TODO(scale): cache this in Redis — it runs on every location ping.
  private async approvedVehicleType(driverId: string): Promise<VehicleType> {
    const vehicleType = await this.users.findApprovedDriverVehicle(driverId)
    if (!vehicleType) throw new ForbiddenException('Only approved drivers can share their location')
    return vehicleType
  }
}

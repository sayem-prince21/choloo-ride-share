import { ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common'
import { REALTIME_EVENTS, VEHICLE_TYPES } from '@choloo/types'
import type { Coordinates, DriverLocationUpdate, VehicleType } from '@choloo/types'
import { Redis } from 'ioredis'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { RealtimeService } from '../realtime/realtime.service.js'
import { UsersService } from '../users/users.service.js'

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
}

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
  ) {}

  async updateDriverLocation(driverId: string, update: DriverLocationUpdate): Promise<void> {
    // The phone's background GPS keeps running; without this, a driver taken offline
    // would be put straight back on the map by their next ping.
    if (await this.redis.exists(keys.paused(driverId))) {
      throw new ConflictException('You were taken offline. Tap "Go online" to get rides again.')
    }
    const vehicleType = await this.approvedVehicleType(driverId)
    await this.redis
      .multi()
      .geoadd(keys.geo(vehicleType), update.lng, update.lat, driverId)
      .set(keys.alive(driverId), '1', 'EX', ALIVE_TTL_SECONDS)
      .exec()

    const active = await this.redis.get(keys.activeTrip(driverId))
    if (active) {
      const { tripId, riderId } = JSON.parse(active) as { tripId: string; riderId: string }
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

  /** The driver tapped "Go online". */
  async resume(driverId: string): Promise<void> {
    await this.redis.del(keys.paused(driverId))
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

import { ForbiddenException, Inject, Injectable } from '@nestjs/common'
import { VEHICLE_TYPES } from '@choloo/types'
import type { Coordinates, DriverLocationUpdate, VehicleType } from '@choloo/types'
import { Redis } from 'ioredis'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { UsersService } from '../users/users.service.js'

/** A driver who has not pinged for this long is treated as offline. */
const ALIVE_TTL_SECONDS = 30

const keys = {
  /** Redis GEO set of online drivers, one per vehicle type. */
  geo: (vehicleType: VehicleType) => `drivers:geo:${vehicleType}`,
  alive: (driverId: string) => `drivers:alive:${driverId}`,
}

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
  ) {}

  async updateDriverLocation(driverId: string, update: DriverLocationUpdate): Promise<void> {
    const vehicleType = await this.approvedVehicleType(driverId)
    await this.redis
      .multi()
      .geoadd(keys.geo(vehicleType), update.lng, update.lat, driverId)
      .set(keys.alive(driverId), '1', 'EX', ALIVE_TTL_SECONDS)
      .exec()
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
    const alive = await this.redis.mget(results.map(([driverId]) => keys.alive(driverId)))
    return results
      .filter((_, index) => alive[index] !== null)
      .map(([driverId, distance]) => ({ driverId, distanceMeters: Number(distance) }))
  }

  // TODO(scale): cache this in Redis — it runs on every location ping.
  private async approvedVehicleType(driverId: string): Promise<VehicleType> {
    const vehicleType = await this.users.findApprovedDriverVehicle(driverId)
    if (!vehicleType) throw new ForbiddenException('Only approved drivers can share their location')
    return vehicleType
  }
}

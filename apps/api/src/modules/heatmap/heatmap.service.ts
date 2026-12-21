import { Inject, Injectable } from '@nestjs/common'
import { VEHICLE_TYPES } from '@choloo/types'
import type { Coordinates, HeatCell, Heatmap } from '@choloo/types'
import type { Redis } from 'ioredis'
import { sql } from 'drizzle-orm'
import { haversineMeters } from '../../common/geo/haversine.js'
import { READ_DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { LocationService } from '../location/location.service.js'

/** Requests from this far back count as "now". */
const WINDOW_MINUTES = 30
/** Grid size in degrees: about 550 m north–south in Dhaka. */
const CELL_DEGREES = 0.005
const CELL_METERS = 550
/** Cells with fewer requests are left out, so no single rider's pickup can be inferred. */
const MIN_REQUESTS = 2
/** The whole-city grid is computed at most once a minute, whatever the number of drivers. */
const CACHE_KEY = 'heatmap:v1'
const CACHE_SECONDS = 60
/** Drivers see cells within this distance, the busiest first. */
const DRIVER_RADIUS_METERS = 6000
const DRIVER_MAX_CELLS = 30

/** Where riders are asking for rides right now, compared with free drivers there. */
@Injectable()
export class HeatmapService {
  constructor(
    /** A minute-old city view: the replica is ideal. */
    @Inject(READ_DATABASE) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly location: LocationService,
  ) {}

  async city(): Promise<Heatmap> {
    const cached = await this.redis.get(CACHE_KEY)
    if (cached) return JSON.parse(cached) as Heatmap
    const heatmap = await this.compute()
    await this.redis.set(CACHE_KEY, JSON.stringify(heatmap), 'EX', CACHE_SECONDS)
    return heatmap
  }

  async near(point: Coordinates): Promise<Heatmap> {
    const city = await this.city()
    const cells = city.cells
      .map((cell) => ({ ...cell, distanceMeters: Math.round(haversineMeters(point, cell)) }))
      .filter((cell) => cell.distanceMeters <= DRIVER_RADIUS_METERS)
      .sort((a, b) => b.level - a.level || a.distanceMeters - b.distanceMeters)
      .slice(0, DRIVER_MAX_CELLS)
    return { ...city, cells }
  }

  private async compute(): Promise<Heatmap> {
    const result = await this.db.execute<{ lat: number; lng: number; requests: number }>(sql`
      SELECT ST_Y(cell) AS lat, ST_X(cell) AS lng, count(*)::int AS requests
      FROM (
        SELECT ST_SnapToGrid(pickup_point, ${CELL_DEGREES}) AS cell
        FROM trips
        WHERE requested_at > now() - make_interval(mins => ${WINDOW_MINUTES})
      ) recent
      GROUP BY cell
      HAVING count(*) >= ${MIN_REQUESTS}`)

    const cells: HeatCell[] = await Promise.all(
      result.rows.map(async (row) => {
        const centre = { lat: Number(row.lat), lng: Number(row.lng) }
        const nearby = await Promise.all(
          VEHICLE_TYPES.map((type) =>
            this.location.findNearbyDrivers(centre, type, CELL_METERS / 2 + 150, 50),
          ),
        )
        const drivers = nearby.reduce((total, list) => total + list.length, 0)
        return { ...centre, requests: row.requests, drivers, level: levelOf(row.requests, drivers) }
      }),
    )
    return {
      generatedAt: new Date().toISOString(),
      windowMinutes: WINDOW_MINUTES,
      cellMeters: CELL_METERS,
      cells,
    }
  }
}

/** How much more demand than supply: riders per free driver. */
export function levelOf(requests: number, drivers: number): 1 | 2 | 3 {
  const perDriver = requests / Math.max(1, drivers)
  if (perDriver >= 3) return 3
  if (perDriver >= 1.5) return 2
  return 1
}

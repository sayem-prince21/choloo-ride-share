import { Inject, Injectable } from '@nestjs/common'
import type { DriverSummary, User, VehicleType } from '@choloo/types'
import { and, avg, count, eq, inArray } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { drivers, ratings, users, vehicles } from '../../infrastructure/database/schema.js'

type UserRow = typeof users.$inferSelect

@Injectable()
export class UsersService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Signing in with a new phone number creates a rider account. */
  async findOrCreateByPhone(phone: string): Promise<User> {
    await this.db.insert(users).values({ phone }).onConflictDoNothing({ target: users.phone })
    const [row] = await this.db.select().from(users).where(eq(users.phone, phone)).limit(1)
    if (!row) throw new Error(`User ${phone} vanished right after being created`)
    return toUser(row)
  }

  async findById(id: string): Promise<User | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1)
    return row ? toUser(row) : null
  }

  /**
   * The type of the active vehicle of an approved driver, or null when the user is not
   * an approved driver (still in verification, rejected or suspended) or has no vehicle.
   */
  async findApprovedDriverVehicle(userId: string): Promise<VehicleType | null> {
    const [driver] = await this.db
      .select({ vehicleType: vehicles.type })
      .from(drivers)
      .innerJoin(vehicles, and(eq(vehicles.driverId, drivers.userId), eq(vehicles.isActive, true)))
      .where(and(eq(drivers.userId, userId), eq(drivers.kycStatus, 'approved')))
      .limit(1)
    return driver?.vehicleType ?? null
  }

  /** What riders see of their drivers, for many drivers in two queries. */
  async findDriverSummaries(driverIds: readonly string[]): Promise<Map<string, DriverSummary>> {
    const summaries = new Map<string, DriverSummary>()
    if (driverIds.length === 0) return summaries
    const ids = [...driverIds]

    const [profiles, stats] = await Promise.all([
      this.db
        .select({
          id: drivers.userId,
          name: users.name,
          photoUrl: drivers.photoUrl,
          vehicleType: vehicles.type,
          vehicleModel: vehicles.model,
          vehicleColor: vehicles.color,
          plateNumber: vehicles.plateNumber,
        })
        .from(drivers)
        .innerJoin(users, eq(users.id, drivers.userId))
        .innerJoin(
          vehicles,
          and(eq(vehicles.driverId, drivers.userId), eq(vehicles.isActive, true)),
        )
        .where(inArray(drivers.userId, ids)),
      this.db
        .select({ driverId: ratings.rateeId, average: avg(ratings.score), total: count() })
        .from(ratings)
        .where(inArray(ratings.rateeId, ids))
        .groupBy(ratings.rateeId),
    ])

    const statsByDriver = new Map(stats.map((row) => [row.driverId, row]))
    for (const profile of profiles) {
      const stat = statsByDriver.get(profile.id)
      summaries.set(profile.id, {
        ...profile,
        rating: stat?.average ? Math.round(Number(stat.average) * 10) / 10 : null,
        ratingCount: stat?.total ?? 0,
      })
    }
    return summaries
  }
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    role: row.role,
    adminRole: row.adminRole,
    createdAt: row.createdAt.toISOString(),
  }
}

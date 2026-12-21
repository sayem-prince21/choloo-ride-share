import { Inject, Injectable } from '@nestjs/common'
import type { DriverSummary, User, VehicleType } from '@choloo/types'
import { and, avg, count, eq, inArray, isNotNull } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { drivers, ratings, users } from '../../infrastructure/database/schema.js'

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

  /** The vehicle an approved driver drives, or null if they are not an approved driver. */
  async findApprovedDriverVehicle(userId: string): Promise<VehicleType | null> {
    const [driver] = await this.db
      .select({ vehicleType: drivers.vehicleType })
      .from(drivers)
      .where(and(eq(drivers.userId, userId), isNotNull(drivers.approvedAt)))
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
          vehicleType: drivers.vehicleType,
          vehicleModel: drivers.vehicleModel,
          vehicleColor: drivers.vehicleColor,
          plateNumber: drivers.plateNumber,
        })
        .from(drivers)
        .innerJoin(users, eq(users.id, drivers.userId))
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

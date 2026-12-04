import { Inject, Injectable } from '@nestjs/common'
import type { User, VehicleType } from '@choloo/types'
import { and, eq, isNotNull } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { drivers, users } from '../../infrastructure/database/schema.js'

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
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
  }
}

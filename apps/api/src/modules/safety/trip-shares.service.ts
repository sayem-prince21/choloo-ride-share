import { createHash, randomBytes } from 'node:crypto'
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { TripStatus } from '@choloo/types'
import { and, eq, gt, isNull } from 'drizzle-orm'
import type { Env } from '../../config/env.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import {
  trips,
  tripShares,
  trustedContacts,
  users,
  vehicles,
} from '../../infrastructure/database/schema.js'
import { LocationService } from '../location/location.service.js'
import { SMS_SENDER } from '../notifications/sms-sender.js'
import type { SmsSender } from '../notifications/sms-sender.js'
import { displayName } from './safety-texts.js'
import type { SharedTripView } from './share-page.js'

/** A link works at most this long after it was made… */
const LINK_TTL_MS = 12 * 3600_000
/** …and stops this long after the ride ends (the contact can still see "finished safely"). */
const AFTER_END_MS = 3600_000
const ACTIVE: TripStatus[] = ['requested', 'accepted', 'driver_arrived', 'in_progress']

type Writer = Pick<Database, 'insert'>

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Live trip links for people without the app (trusted contacts, family). */
@Injectable()
export class TripSharesService {
  private readonly logger = new Logger(TripSharesService.name)

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
    private readonly location: LocationService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Makes a new link. The plain token exists only in the returned URL. */
  async create(
    writer: Writer,
    tripId: string,
    userId: string,
  ): Promise<{ url: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + LINK_TTL_MS)
    await writer
      .insert(tripShares)
      .values({ tripId, createdBy: userId, tokenHash: hashToken(token), expiresAt })
    return {
      url: `${this.config.get('PUBLIC_API_URL', { infer: true })}/share/${token}`,
      expiresAt,
    }
  }

  async revokeAll(tripId: string, userId: string): Promise<void> {
    await this.db
      .update(tripShares)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(tripShares.tripId, tripId),
          eq(tripShares.createdBy, userId),
          isNull(tripShares.revokedAt),
        ),
      )
  }

  /**
   * Texts `message(name)` to each of the user's trusted contacts. Each send is separate:
   * one bad number doesn't stop the others. Returns how many were sent.
   */
  async textContacts(userId: string, message: (name: string) => string): Promise<number> {
    const [user] = await this.db
      .select({ name: users.name, phone: users.phone })
      .from(users)
      .where(eq(users.id, userId))
    const contacts = await this.db
      .select()
      .from(trustedContacts)
      .where(eq(trustedContacts.userId, userId))
    if (!user || contacts.length === 0) return 0
    const text = message(displayName(user.name, user.phone))
    const results = await Promise.allSettled(
      contacts.map((contact) => this.sms.send(contact.phone, text)),
    )
    const failed = results.filter((result) => result.status === 'rejected').length
    if (failed > 0)
      this.logger.warn(
        `${failed} of ${contacts.length} trusted-contact SMS failed for user ${userId}`,
      )
    if (failed === contacts.length) throw new Error('No trusted-contact SMS could be sent')
    return contacts.length - failed
  }

  /** What the public page shows for `token`, or 404 when it's unknown, revoked or expired. */
  async view(token: string): Promise<SharedTripView> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new NotFoundException()
    const [row] = await this.db
      .select({ share: tripShares, trip: trips, sharer: { name: users.name, phone: users.phone } })
      .from(tripShares)
      .innerJoin(trips, eq(trips.id, tripShares.tripId))
      .innerJoin(users, eq(users.id, tripShares.createdBy))
      .where(
        and(
          eq(tripShares.tokenHash, hashToken(token)),
          isNull(tripShares.revokedAt),
          gt(tripShares.expiresAt, new Date()),
        ),
      )
    if (!row) throw new NotFoundException()
    const { trip } = row
    const endedAt = trip.completedAt ?? trip.cancelledAt
    if (!ACTIVE.includes(trip.status) && endedAt && Date.now() - endedAt.getTime() > AFTER_END_MS) {
      throw new NotFoundException()
    }

    let driverName: string | null = null
    let vehicle: string | null = null
    let plate: string | null = null
    let driverPosition: SharedTripView['driverPosition'] = null
    if (trip.driverId) {
      const [driver] = await this.db
        .select({ name: users.name, vehicle: vehicles })
        .from(users)
        .leftJoin(vehicles, and(eq(vehicles.driverId, users.id), eq(vehicles.isActive, true)))
        .where(eq(users.id, trip.driverId))
      // First name only: enough to recognise, not enough to look someone up.
      driverName = driver?.name?.split(/\s+/)[0] ?? null
      if (driver?.vehicle) {
        vehicle = [driver.vehicle.color, driver.vehicle.model].filter(Boolean).join(' ') || null
        plate = driver.vehicle.plateNumber
      }
      if (ACTIVE.includes(trip.status)) {
        driverPosition = await this.location.getPosition(trip.driverId, trip.vehicleType)
      }
    }
    return {
      status: trip.status,
      sharedBy: displayName(row.sharer.name, row.sharer.phone),
      pickup: trip.pickupAddress,
      dropoff: trip.dropoffAddress,
      driverName,
      vehicle,
      plate,
      driverPosition,
      updatedAt: new Date(),
    }
  }
}

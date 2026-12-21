import type { OnModuleInit } from '@nestjs/common'
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { MAX_TRUSTED_CONTACTS } from '@choloo/types'
import type {
  AddTrustedContactInput,
  ListSosQuery,
  RaiseSosInput,
  SosAlert,
  SosReceipt,
  TripShareLink,
  TripStatus,
  TrustedContact,
} from '@choloo/types'
import { and, count, desc, eq, inArray, ne } from 'drizzle-orm'
import { RateLimiter } from '../../common/rate-limit/rate-limiter.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import {
  sosAlerts,
  trips,
  trustedContacts,
  users,
  vehicles,
} from '../../infrastructure/database/schema.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { LocationService } from '../location/location.service.js'
import { PushService } from '../notifications/push.service.js'
import { shareSms, sosSms } from './safety-texts.js'
import { TripSharesService } from './trip-shares.service.js'

const SOS_RAISED = 'safety.sos_raised'
/** A trip can be shared from booking until the ride ends. */
const SHAREABLE: TripStatus[] = ['requested', 'accepted', 'driver_arrived', 'in_progress']
/** SOS during the ride, and for a short while after it (something can happen at drop-off). */
const SOS_DURING: TripStatus[] = ['accepted', 'driver_arrived', 'in_progress']
const SOS_AFTER_END_MS = 30 * 60_000
const SHARE_LIMIT = { name: 'trip-share', limit: 10, windowSeconds: 3600 }
const CONTACT_LIMIT = { name: 'trusted-contact-add', limit: 20, windowSeconds: 86_400 }

type TripRow = typeof trips.$inferSelect
type AlertRow = typeof sosAlerts.$inferSelect

const ACK_TEXT = {
  bn: {
    title: 'সাপোর্ট টিম আপনার SOS দেখেছে',
    body: 'আমরা আপনার সাথে যোগাযোগ করছি। বিপদে থাকলে ৯৯৯-এ কল করুন।',
  },
  en: {
    title: 'Support has seen your SOS',
    body: "We're contacting you now. If you're in danger, call 999.",
  },
}

/** Trusted contacts, trip sharing and SOS. */
@Injectable()
export class SafetyService implements OnModuleInit {
  private readonly logger = new Logger(SafetyService.name)

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly shares: TripSharesService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly push: PushService,
    private readonly location: LocationService,
    private readonly limiter: RateLimiter,
  ) {}

  onModuleInit(): void {
    this.outbox.register<{ alertId: string }>(SOS_RAISED, ({ payload }) =>
      this.onSosRaised(payload.alertId),
    )
  }

  // --- Trusted contacts

  async listContacts(user: AuthUser): Promise<TrustedContact[]> {
    const rows = await this.db
      .select()
      .from(trustedContacts)
      .where(eq(trustedContacts.userId, user.id))
      .orderBy(trustedContacts.createdAt)
    return rows.map(toContact)
  }

  async addContact(user: AuthUser, input: AddTrustedContactInput): Promise<TrustedContact> {
    await this.limiter.hit(CONTACT_LIMIT, user.id)
    const [own] = await this.db
      .select({ phone: users.phone })
      .from(users)
      .where(eq(users.id, user.id))
    if (own?.phone === input.phone)
      throw new UnprocessableEntityException("You can't add your own number")
    return this.db.transaction(async (tx) => {
      // Lock the user's row so two parallel adds can't both slip under the limit.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update')
      const [{ total } = { total: 0 }] = await tx
        .select({ total: count() })
        .from(trustedContacts)
        .where(eq(trustedContacts.userId, user.id))
      if (total >= MAX_TRUSTED_CONTACTS) {
        throw new ConflictException(`You can have at most ${MAX_TRUSTED_CONTACTS} trusted contacts`)
      }
      const [row] = await tx
        .insert(trustedContacts)
        .values({ userId: user.id, name: input.name, phone: input.phone })
        .onConflictDoNothing()
        .returning()
      if (!row) throw new ConflictException('This number is already in your trusted contacts')
      return toContact(row)
    })
  }

  async removeContact(user: AuthUser, id: string): Promise<void> {
    const removed = await this.db
      .delete(trustedContacts)
      .where(and(eq(trustedContacts.id, id), eq(trustedContacts.userId, user.id)))
      .returning({ id: trustedContacts.id })
    if (removed.length === 0) throw new NotFoundException('Contact not found')
  }

  // --- Sharing a trip

  async share(tripId: string, user: AuthUser, notifyContacts: boolean): Promise<TripShareLink> {
    const trip = await this.participantTrip(tripId, user)
    if (!SHAREABLE.includes(trip.status))
      throw new ConflictException('Only a ride that is on can be shared')
    await this.limiter.hit(SHARE_LIMIT, user.id)
    const link = await this.shares.create(this.db, tripId, user.id)
    let contactsNotified = 0
    if (notifyContacts) {
      contactsNotified = await this.shares
        .textContacts(user.id, (name) => shareSms(name, link.url))
        .catch(() => 0)
    }
    return { url: link.url, expiresAt: link.expiresAt.toISOString(), contactsNotified }
  }

  async stopSharing(tripId: string, user: AuthUser): Promise<void> {
    await this.participantTrip(tripId, user)
    await this.shares.revokeAll(tripId, user.id)
  }

  // --- SOS

  /**
   * Saves the alert and its outbox event together, so the alert reaches support and the
   * trusted contacts even if this server dies right after answering. Pressing again while
   * an alert is open returns that alert.
   */
  async raiseSos(tripId: string, user: AuthUser, input: RaiseSosInput): Promise<SosReceipt> {
    const trip = await this.participantTrip(tripId, user)
    const endedAt = trip.completedAt
    const recentlyEnded =
      trip.status === 'completed' &&
      endedAt !== null &&
      Date.now() - endedAt.getTime() < SOS_AFTER_END_MS
    if (!SOS_DURING.includes(trip.status) && !recentlyEnded) {
      throw new ConflictException('SOS works during a ride. If you are in danger, call 999.')
    }
    const location =
      input.lat !== undefined && input.lng !== undefined ? { x: input.lng, y: input.lat } : null
    const contacts = await this.db
      .select({ total: count() })
      .from(trustedContacts)
      .where(eq(trustedContacts.userId, user.id))

    const alert = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(sosAlerts)
        .values({ tripId, raisedBy: user.id, location })
        .onConflictDoNothing()
        .returning()
      if (!created) {
        const [open] = await tx
          .select()
          .from(sosAlerts)
          .where(
            and(
              eq(sosAlerts.tripId, tripId),
              eq(sosAlerts.raisedBy, user.id),
              ne(sosAlerts.status, 'resolved'),
            ),
          )
        return { row: open!, isNew: false }
      }
      await this.outbox.add(tx, SOS_RAISED, tripId, { alertId: created.id })
      return { row: created, isNew: true }
    })
    if (alert.isNew) {
      this.outbox.nudge()
      // Loud in the logs, so error tracking pages whoever is on call.
      this.logger.warn(
        `SOS raised on trip ${tripId} by ${user.role} ${user.id} (alert ${alert.row.id})`,
      )
    }
    return {
      id: alert.row.id,
      status: alert.row.status,
      createdAt: alert.row.createdAt.toISOString(),
      contactsNotified: contacts[0]?.total ?? 0,
    }
  }

  /** Runs from the outbox: a fresh live link to every trusted contact. Retried on failure. */
  private async onSosRaised(alertId: string): Promise<void> {
    const [alert] = await this.db.select().from(sosAlerts).where(eq(sosAlerts.id, alertId))
    if (!alert) return
    const link = await this.shares.create(this.db, alert.tripId, alert.raisedBy)
    await this.shares.textContacts(alert.raisedBy, (name) => sosSms(name, link.url))
  }

  // --- Admin safety queue

  async listAlerts(query: ListSosQuery): Promise<SosAlert[]> {
    const rows = await this.db
      .select({ alert: sosAlerts, trip: trips })
      .from(sosAlerts)
      .innerJoin(trips, eq(trips.id, sosAlerts.tripId))
      .where(query.status ? eq(sosAlerts.status, query.status) : undefined)
      .orderBy(desc(sosAlerts.createdAt))
      .limit(query.limit)
    if (rows.length === 0) return []

    const people = new Set<string>()
    for (const { alert, trip } of rows) {
      people.add(alert.raisedBy).add(trip.riderId)
      if (trip.driverId) people.add(trip.driverId)
    }
    const userRows = await this.db
      .select({ id: users.id, name: users.name, phone: users.phone })
      .from(users)
      .where(inArray(users.id, [...people]))
    const byId = new Map(userRows.map((row) => [row.id, row]))
    const driverIds = rows.flatMap(({ trip }) => (trip.driverId ? [trip.driverId] : []))
    const plateRows = driverIds.length
      ? await this.db
          .select({ driverId: vehicles.driverId, plate: vehicles.plateNumber })
          .from(vehicles)
          .where(and(inArray(vehicles.driverId, driverIds), eq(vehicles.isActive, true)))
      : []
    const plates = new Map(plateRows.map((row) => [row.driverId, row.plate]))

    return Promise.all(
      rows.map(async ({ alert, trip }) => {
        const raisedByRider = alert.raisedBy === trip.riderId
        const otherId = raisedByRider ? trip.driverId : trip.riderId
        const raiser = byId.get(alert.raisedBy)!
        const other = otherId ? byId.get(otherId) : undefined
        const driverPosition =
          trip.driverId && alert.status !== 'resolved'
            ? await this.location.getPosition(trip.driverId, trip.vehicleType)
            : null
        return toAlert(alert, trip, {
          raiser: { role: raisedByRider ? 'rider' : 'driver', ...raiser },
          other: other
            ? { role: raisedByRider ? 'driver' : 'rider', name: other.name, phone: other.phone }
            : null,
          plate: trip.driverId ? (plates.get(trip.driverId) ?? null) : null,
          driverPosition,
        })
      }),
    )
  }

  async acknowledge(alertId: string, admin: AuthUser): Promise<void> {
    const alert = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(sosAlerts)
        .set({ status: 'acknowledged', acknowledgedAt: new Date(), acknowledgedBy: admin.id })
        .where(and(eq(sosAlerts.id, alertId), eq(sosAlerts.status, 'open')))
        .returning()
      if (!row) throw await this.notOpen(alertId)
      await this.audit.record(
        { actorId: admin.id, action: 'sos.acknowledged', targetType: 'sos', targetId: alertId },
        tx,
      )
      return row
    })
    // Tell the person their alert was seen: it matters to someone who is scared.
    await this.push.notifyUsers([alert.raisedBy], (language) => ACK_TEXT[language], {
      tripId: alert.tripId,
      kind: 'sos',
    })
  }

  async resolve(alertId: string, admin: AuthUser, note: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(sosAlerts)
        .set({
          status: 'resolved',
          resolvedAt: new Date(),
          resolvedBy: admin.id,
          resolutionNote: note,
        })
        .where(and(eq(sosAlerts.id, alertId), ne(sosAlerts.status, 'resolved')))
        .returning({ id: sosAlerts.id })
      if (!row) throw await this.notOpen(alertId)
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'sos.resolved',
          targetType: 'sos',
          targetId: alertId,
          details: { note },
        },
        tx,
      )
    })
  }

  private async notOpen(alertId: string): Promise<Error> {
    const [exists] = await this.db
      .select({ status: sosAlerts.status })
      .from(sosAlerts)
      .where(eq(sosAlerts.id, alertId))
    return exists
      ? new ConflictException(`This alert is already ${exists.status}`)
      : new NotFoundException('Alert not found')
  }

  /** The trip, if `user` is its rider or its assigned driver; 404 otherwise. */
  private async participantTrip(tripId: string, user: AuthUser): Promise<TripRow> {
    const [trip] = await this.db.select().from(trips).where(eq(trips.id, tripId))
    const isRider = trip && user.role === 'rider' && trip.riderId === user.id
    const isDriver = trip && user.role === 'driver' && trip.driverId === user.id
    if (!trip || (!isRider && !isDriver)) throw new NotFoundException('Trip not found')
    return trip
  }
}

function toContact(row: typeof trustedContacts.$inferSelect): TrustedContact {
  return { id: row.id, name: row.name, phone: row.phone, createdAt: row.createdAt.toISOString() }
}

function toAlert(
  alert: AlertRow,
  trip: TripRow,
  extra: {
    raiser: SosAlert['raisedBy']
    other: SosAlert['otherParty']
    plate: string | null
    driverPosition: SosAlert['driverPosition']
  },
): SosAlert {
  return {
    id: alert.id,
    status: alert.status,
    createdAt: alert.createdAt.toISOString(),
    location: alert.location ? { lat: alert.location.y, lng: alert.location.x } : null,
    raisedBy: extra.raiser,
    otherParty: extra.other,
    trip: {
      id: trip.id,
      status: trip.status,
      pickup: trip.pickupAddress,
      dropoff: trip.dropoffAddress,
      vehiclePlate: extra.plate,
    },
    acknowledgedAt: alert.acknowledgedAt?.toISOString() ?? null,
    acknowledgedBy: alert.acknowledgedBy,
    resolvedAt: alert.resolvedAt?.toISOString() ?? null,
    resolvedBy: alert.resolvedBy,
    resolutionNote: alert.resolutionNote,
    driverPosition: extra.driverPosition,
  }
}

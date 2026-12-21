import { randomUUID } from 'node:crypto'
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import type { OnModuleInit } from '@nestjs/common'
import { REALTIME_EVENTS, requiredKycDocuments } from '@choloo/types'
import type {
  DriverListItem,
  KycDecisionInput,
  KycDocumentConfirmInput,
  KycDocumentSummary,
  KycDocumentType,
  KycOverview,
  KycProfileInput,
  KycStatus,
  KycUploadRequest,
  KycUploadTicket,
  KycVehicleInput,
  ListDriversQuery,
} from '@choloo/types'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import {
  drivers,
  kycDocuments,
  trips,
  users,
  vehicles,
} from '../../infrastructure/database/schema.js'
import { OBJECT_STORAGE } from '../../infrastructure/storage/object-storage.js'
import type { ObjectStorage } from '../../infrastructure/storage/object-storage.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import type { OutboxEvent } from '../../infrastructure/outbox/outbox.service.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { LocationService } from '../location/location.service.js'
import { PushService } from '../notifications/push.service.js'
import { RealtimeService } from '../realtime/realtime.service.js'
import { InvalidKycTransitionError, canEditOrSubmit, decide } from './domain/kyc-state-machine.js'
import { kycStatusText } from './kyc-messages.js'

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
}
const KYC_CHANGED = 'driver.kyc_changed'

interface KycChangedEvent {
  driverId: string
  status: KycStatus
  reason: string | null
}

/**
 * Driver verification: profile, vehicle and documents from the driver, decisions from
 * the admin team. Documents go straight from the phone to private storage through
 * short-lived signed URLs; the API never handles the file itself.
 */
@Injectable()
export class KycService implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly location: LocationService,
    private readonly push: PushService,
    private readonly realtime: RealtimeService,
  ) {}

  onModuleInit(): void {
    this.outbox.register<KycChangedEvent>(KYC_CHANGED, (event) => this.onKycChanged(event))
  }

  /**
   * A signed-in rider account becomes a driver account (to start verification).
   * One phone number has one role, so the person can't use the rider app with it any more.
   */
  async apply(user: AuthUser): Promise<void> {
    if (user.role === 'driver') return
    if (user.role !== 'rider') throw new ForbiddenException('This account cannot become a driver')
    const [open] = await this.db
      .select({ id: trips.id })
      .from(trips)
      .where(
        and(
          eq(trips.riderId, user.id),
          inArray(trips.status, ['requested', 'accepted', 'driver_arrived', 'in_progress']),
        ),
      )
      .limit(1)
    if (open) throw new ConflictException('Finish your current ride first')

    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ role: 'driver' }).where(eq(users.id, user.id))
      await tx.insert(drivers).values({ userId: user.id }).onConflictDoNothing()
    })
  }

  async overview(driverId: string, withViewUrls = false): Promise<KycOverview> {
    const [row] = await this.db
      .select({ driver: drivers, user: { name: users.name, phone: users.phone } })
      .from(drivers)
      .innerJoin(users, eq(users.id, drivers.userId))
      .where(eq(drivers.userId, driverId))
      .limit(1)
    if (!row) throw new NotFoundException('Driver not found')

    const [vehicle] = await this.db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.driverId, driverId), eq(vehicles.isActive, true)))
      .limit(1)

    // The newest upload of each type.
    const latest = await this.db
      .selectDistinctOn([kycDocuments.type])
      .from(kycDocuments)
      .where(eq(kycDocuments.driverId, driverId))
      .orderBy(kycDocuments.type, desc(kycDocuments.createdAt))

    const documents: KycDocumentSummary[] = await Promise.all(
      latest.map(async (doc) => ({
        id: doc.id,
        type: doc.type,
        status: doc.status,
        rejectionReason: doc.rejectionReason,
        uploadedAt: doc.createdAt.toISOString(),
        contentType: doc.contentType,
        ...(withViewUrls && { viewUrl: await this.storage.signDownload(doc.storageKey) }),
      })),
    )
    const byType = new Map(documents.map((doc) => [doc.type, doc]))
    const missing = requiredKycDocuments(vehicle?.type ?? null).filter(
      (type) => !byType.has(type) || byType.get(type)?.status === 'rejected',
    )
    const { driver } = row
    const profileComplete = Boolean(row.user.name && driver.licenseNumber)

    return {
      driverId,
      name: row.user.name,
      phone: row.user.phone,
      status: driver.kycStatus,
      statusReason: driver.kycStatusReason,
      licenseNumber: driver.licenseNumber,
      vehicle: vehicle
        ? {
            id: vehicle.id,
            type: vehicle.type,
            plateNumber: vehicle.plateNumber,
            model: vehicle.model,
            color: vehicle.color,
            registrationNumber: vehicle.registrationNumber,
          }
        : null,
      documents,
      missing,
      canSubmit:
        canEditOrSubmit(driver.kycStatus) && profileComplete && !!vehicle && missing.length === 0,
      submittedAt: driver.kycSubmittedAt?.toISOString() ?? null,
      reviewedAt: driver.kycReviewedAt?.toISOString() ?? null,
    }
  }

  async saveProfile(driverId: string, input: KycProfileInput): Promise<KycOverview> {
    await this.assertEditable(driverId)
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ name: input.name }).where(eq(users.id, driverId))
      await tx
        .update(drivers)
        .set({ licenseNumber: input.licenseNumber })
        .where(eq(drivers.userId, driverId))
    })
    return this.overview(driverId)
  }

  /** Creates or updates the driver's one active vehicle. */
  async saveVehicle(driverId: string, input: KycVehicleInput): Promise<KycOverview> {
    await this.assertEditable(driverId)
    const values = {
      type: input.type,
      plateNumber: input.plateNumber,
      model: input.model,
      color: input.color,
      registrationNumber: input.registrationNumber ?? null,
    }
    try {
      const [current] = await this.db
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(and(eq(vehicles.driverId, driverId), eq(vehicles.isActive, true)))
        .limit(1)
      if (current) await this.db.update(vehicles).set(values).where(eq(vehicles.id, current.id))
      else await this.db.insert(vehicles).values({ driverId, ...values })
    } catch (error) {
      const cause = (error as { cause?: { constraint?: string } }).cause
      if (cause?.constraint === 'vehicles_plate_number_idx') {
        throw new ConflictException('This number plate is already registered')
      }
      throw error
    }
    return this.overview(driverId)
  }

  /** A signed URL the app uploads one file to. The key is tied to this driver. */
  async uploadTicket(driverId: string, input: KycUploadRequest): Promise<KycUploadTicket> {
    await this.assertEditable(driverId)
    const storageKey = `kyc/${driverId}/${input.type}/${randomUUID()}.${EXTENSIONS[input.contentType]}`
    const signed = await this.storage.signUpload(storageKey, input.contentType, input.sizeBytes)
    return {
      uploadUrl: signed.url,
      headers: signed.headers,
      storageKey,
      expiresInSeconds: signed.expiresInSeconds,
    }
  }

  /** After the upload: checks the file really is in storage, then records it. */
  async confirmDocument(driverId: string, input: KycDocumentConfirmInput): Promise<KycOverview> {
    await this.assertEditable(driverId)
    // A driver can only claim files under their own folder and the matching type.
    if (!input.storageKey.startsWith(`kyc/${driverId}/${input.type}/`)) {
      throw new ForbiddenException('This file does not belong to you')
    }
    const stored = await this.storage.stat(input.storageKey)
    if (!stored) throw new NotFoundException('Upload not found; please upload the file again')

    const [vehicle] = await this.db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.driverId, driverId), eq(vehicles.isActive, true)))
      .limit(1)
    const isVehiclePaper = (
      ['vehicle_registration', 'tax_token', 'fitness_certificate'] as KycDocumentType[]
    ).includes(input.type)

    await this.db
      .insert(kycDocuments)
      .values({
        driverId,
        vehicleId: isVehiclePaper ? (vehicle?.id ?? null) : null,
        type: input.type,
        storageKey: input.storageKey,
        contentType: stored.contentType ?? 'application/octet-stream',
        sizeBytes: stored.sizeBytes,
      })
      .onConflictDoNothing()
    return this.overview(driverId)
  }

  async submit(driverId: string): Promise<KycOverview> {
    const current = await this.overview(driverId)
    if (!current.canSubmit) {
      throw new ConflictException(
        current.missing.length
          ? `Still missing: ${current.missing.join(', ')}`
          : 'Fill in your details and vehicle first',
      )
    }
    const [updated] = await this.db
      .update(drivers)
      .set({ kycStatus: 'pending_review', kycStatusReason: null, kycSubmittedAt: new Date() })
      .where(
        and(eq(drivers.userId, driverId), inArray(drivers.kycStatus, ['incomplete', 'rejected'])),
      )
      .returning({ userId: drivers.userId })
    if (!updated) throw new ConflictException('Your application was already sent')
    return this.overview(driverId)
  }

  // ---- Admin

  async list(query: ListDriversQuery): Promise<DriverListItem[]> {
    const rows = await this.db
      .select({
        driverId: drivers.userId,
        name: users.name,
        phone: users.phone,
        status: drivers.kycStatus,
        vehicleType: vehicles.type,
        plateNumber: vehicles.plateNumber,
        updatedAt: sql<Date>`coalesce(${drivers.kycSubmittedAt}, ${drivers.createdAt})`,
      })
      .from(drivers)
      .innerJoin(users, eq(users.id, drivers.userId))
      .leftJoin(vehicles, and(eq(vehicles.driverId, drivers.userId), eq(vehicles.isActive, true)))
      .where(query.kycStatus ? eq(drivers.kycStatus, query.kycStatus) : undefined)
      // Oldest waiting application first, so nobody is forgotten.
      .orderBy(sql`coalesce(${drivers.kycSubmittedAt}, ${drivers.createdAt}) asc`)
      .limit(query.limit)
    return rows.map((row) => ({ ...row, updatedAt: new Date(row.updatedAt).toISOString() }))
  }

  /** Approve, reject (with reason and documents to redo), suspend or reinstate. */
  async decide(admin: AuthUser, driverId: string, input: KycDecisionInput): Promise<KycOverview> {
    await this.db.transaction(async (tx) => {
      const [driver] = await tx
        .select({ status: drivers.kycStatus })
        .from(drivers)
        .where(eq(drivers.userId, driverId))
        .for('update')
      if (!driver) throw new NotFoundException('Driver not found')

      let next: KycStatus
      try {
        next = decide(driver.status, input.decision)
      } catch (error) {
        if (error instanceof InvalidKycTransitionError) throw new ConflictException(error.message)
        throw error
      }
      const reason = 'reason' in input ? input.reason : null
      const now = new Date()

      await tx
        .update(drivers)
        .set({
          kycStatus: next,
          kycStatusReason: reason,
          kycReviewedBy: admin.id,
          kycReviewedAt: now,
        })
        .where(eq(drivers.userId, driverId))

      if (input.decision === 'approve' || input.decision === 'reject') {
        const latest = await tx
          .selectDistinctOn([kycDocuments.type], { id: kycDocuments.id, type: kycDocuments.type })
          .from(kycDocuments)
          .where(eq(kycDocuments.driverId, driverId))
          .orderBy(kycDocuments.type, desc(kycDocuments.createdAt))
        const toRedo = new Set(input.decision === 'reject' ? input.documents : [])
        for (const doc of latest) {
          const rejected = toRedo.has(doc.type)
          await tx
            .update(kycDocuments)
            .set({
              status: rejected ? 'rejected' : 'accepted',
              rejectionReason: rejected ? reason : null,
              reviewedBy: admin.id,
              reviewedAt: now,
            })
            .where(eq(kycDocuments.id, doc.id))
        }
      }

      const action = {
        approve: 'driver.approved',
        reject: 'driver.rejected',
        suspend: 'driver.suspended',
        reinstate: 'driver.reinstated',
      } as const
      await this.audit.record(
        {
          actorId: admin.id,
          action: action[input.decision],
          targetType: 'driver',
          targetId: driverId,
          details: {
            from: driver.status,
            to: next,
            ...(reason && { reason }),
            ...(input.decision === 'reject' && { documents: input.documents }),
          },
        },
        tx,
      )
      const event: KycChangedEvent = { driverId, status: next, reason }
      await this.outbox.add(tx, KYC_CHANGED, driverId, event)
    })
    this.outbox.nudge()
    return this.overview(driverId, true)
  }

  private async onKycChanged({ payload }: OutboxEvent<KycChangedEvent>): Promise<void> {
    // A suspended driver disappears from the map at once.
    if (payload.status === 'suspended') await this.location.goOffline(payload.driverId)
    this.realtime.toUser(payload.driverId, REALTIME_EVENTS.kycUpdated, {
      status: payload.status,
      reason: payload.reason,
    })
    await this.push.notifyUsers([payload.driverId], (language) =>
      kycStatusText(payload.status, language),
    )
  }

  private async assertEditable(driverId: string): Promise<void> {
    const [driver] = await this.db
      .select({ status: drivers.kycStatus })
      .from(drivers)
      .where(eq(drivers.userId, driverId))
      .limit(1)
    if (!driver) throw new NotFoundException('Driver profile not found')
    if (!canEditOrSubmit(driver.status)) {
      throw new ConflictException(
        driver.status === 'pending_review'
          ? 'Your application is being reviewed; changes are not possible now'
          : 'Your verification is closed; contact support to change it',
      )
    }
  }
}

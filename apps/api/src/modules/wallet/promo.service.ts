import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import type { CreatePromoInput, Promo, PromoProblem, VehicleType } from '@choloo/types'
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'
import { isUniqueViolation } from '../../common/database/errors.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { promoRedemptions, promos, trips } from '../../infrastructure/database/schema.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { promoDiscount, promoProblem } from './domain/promo-rules.js'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]
type Reader = Pick<Database, 'select'>
type PromoRow = typeof promos.$inferSelect

const PROBLEM_TEXT: Record<PromoProblem, string> = {
  not_found: 'This promo code does not exist',
  not_started: 'This promo code is not active yet',
  expired: 'This promo code has expired',
  vehicle: 'This promo code is not for this vehicle type',
  min_fare: 'The fare is below this promo code’s minimum',
  first_ride_only: 'This promo code is for first rides only',
  already_used: 'You have already used this promo code',
  used_up: 'This promo code has been fully used',
}

/** Promo codes: checked in quotes, held by a booked ride, used when the ride ends. */
@Injectable()
export class PromoService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** For the fare preview: the discount, or why the code doesn't apply. Holds nothing. */
  async check(
    riderId: string,
    code: string,
    farePoisha: number,
    vehicleType: VehicleType,
  ): Promise<{ code: string; discountPoisha: number } | { code: string; problem: PromoProblem }> {
    const [promo] = await this.db.select().from(promos).where(eq(promos.code, code))
    if (!promo) return { code, problem: 'not_found' }
    const problem = await this.problemFor(this.db, promo, riderId, farePoisha, vehicleType)
    return problem ? { code, problem } : { code, discountPoisha: promoDiscount(promo, farePoisha) }
  }

  /**
   * Holds the promo for a ride being booked, inside the booking transaction. The promo row
   * is locked, so the last use can't be handed to two riders at once.
   */
  async reserve(
    tx: Tx,
    riderId: string,
    trip: { id: string; quotedFarePoisha: number; vehicleType: VehicleType },
    code: string,
  ): Promise<{ promoId: string; discountPoisha: number }> {
    const [promo] = await tx.select().from(promos).where(eq(promos.code, code)).for('update')
    if (!promo) throw this.refuse('not_found')
    const problem = await this.problemFor(
      tx,
      promo,
      riderId,
      trip.quotedFarePoisha,
      trip.vehicleType,
    )
    if (problem) throw this.refuse(problem)
    const discountPoisha = promoDiscount(promo, trip.quotedFarePoisha)
    await tx
      .insert(promoRedemptions)
      .values({ promoId: promo.id, riderId, tripId: trip.id, discountPoisha })
    await tx.update(trips).set({ promoId: promo.id, discountPoisha }).where(eq(trips.id, trip.id))
    return { promoId: promo.id, discountPoisha }
  }

  /** The ride was cancelled: the rider gets the use back. */
  async release(tx: Tx, tripId: string): Promise<void> {
    await tx
      .update(promoRedemptions)
      .set({ status: 'released', updatedAt: new Date() })
      .where(and(eq(promoRedemptions.tripId, tripId), eq(promoRedemptions.status, 'reserved')))
  }

  async redeem(tx: Tx, tripId: string): Promise<void> {
    await tx
      .update(promoRedemptions)
      .set({ status: 'redeemed', updatedAt: new Date() })
      .where(and(eq(promoRedemptions.tripId, tripId), eq(promoRedemptions.status, 'reserved')))
  }

  // --- Admin

  async list(): Promise<Promo[]> {
    const rows = await this.db.select().from(promos).orderBy(desc(promos.createdAt)).limit(200)
    if (rows.length === 0) return []
    const usage = await this.db
      .select({
        promoId: promoRedemptions.promoId,
        status: promoRedemptions.status,
        uses: count(),
        cost: sql<number>`coalesce(sum(${promoRedemptions.discountPoisha}), 0)::int`,
      })
      .from(promoRedemptions)
      .where(
        inArray(
          promoRedemptions.promoId,
          rows.map((row) => row.id),
        ),
      )
      .groupBy(promoRedemptions.promoId, promoRedemptions.status)
    return rows.map((row) => {
      const mine = usage.filter((u) => u.promoId === row.id)
      const redeemed = mine.find((u) => u.status === 'redeemed')
      return toPromo(row, {
        redeemed: redeemed?.uses ?? 0,
        reserved: mine.find((u) => u.status === 'reserved')?.uses ?? 0,
        costPoisha: redeemed?.cost ?? 0,
      })
    })
  }

  async create(admin: AuthUser, input: CreatePromoInput): Promise<Promo> {
    try {
      const row = await this.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(promos)
          .values({
            code: input.code,
            description: input.description,
            discountType: input.discountType,
            percentBps: input.discountType === 'percent' ? (input.percentBps ?? null) : null,
            amountPoisha: input.amountPoisha,
            minFarePoisha: input.minFarePoisha,
            vehicleTypes: input.vehicleTypes,
            startsAt: new Date(input.startsAt),
            endsAt: new Date(input.endsAt),
            maxRedemptions: input.maxRedemptions,
            perRiderLimit: input.perRiderLimit,
            firstRideOnly: input.firstRideOnly,
            createdBy: admin.id,
          })
          .returning()
        await this.audit.record(
          {
            actorId: admin.id,
            action: 'promo.created',
            targetType: 'promo',
            targetId: created!.id,
            details: { code: input.code },
          },
          tx,
        )
        return created!
      })
      return toPromo(row, { redeemed: 0, reserved: 0, costPoisha: 0 })
    } catch (error) {
      if (isUniqueViolation(error, 'promos_code_unique'))
        throw new ConflictException('This code already exists')
      throw error
    }
  }

  /** Stops new bookings with the code; rides that already hold it keep their discount. */
  async deactivate(admin: AuthUser, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(promos)
        .set({ active: false })
        .where(and(eq(promos.id, id), eq(promos.active, true)))
        .returning({ code: promos.code })
      if (!row) {
        const [exists] = await tx.select({ id: promos.id }).from(promos).where(eq(promos.id, id))
        throw exists
          ? new ConflictException('Already turned off')
          : new NotFoundException('Promo not found')
      }
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'promo.deactivated',
          targetType: 'promo',
          targetId: id,
          details: { code: row.code },
        },
        tx,
      )
    })
  }

  private async problemFor(
    reader: Reader,
    promo: PromoRow,
    riderId: string,
    farePoisha: number,
    vehicleType: VehicleType,
  ): Promise<PromoProblem | null> {
    const held = inArray(promoRedemptions.status, ['reserved', 'redeemed'])
    const [[total], [byRider], [rides]] = await Promise.all([
      reader
        .select({ n: count() })
        .from(promoRedemptions)
        .where(and(eq(promoRedemptions.promoId, promo.id), held)),
      reader
        .select({ n: count() })
        .from(promoRedemptions)
        .where(
          and(eq(promoRedemptions.promoId, promo.id), eq(promoRedemptions.riderId, riderId), held),
        ),
      reader
        .select({ n: count() })
        .from(trips)
        .where(and(eq(trips.riderId, riderId), eq(trips.status, 'completed'))),
    ])
    return promoProblem(promo, {
      farePoisha,
      vehicleType,
      now: new Date(),
      riderCompletedRides: rides?.n ?? 0,
      riderUses: byRider?.n ?? 0,
      totalUses: total?.n ?? 0,
    })
  }

  private refuse(problem: PromoProblem): UnprocessableEntityException {
    return new UnprocessableEntityException({ message: PROBLEM_TEXT[problem], problem })
  }
}

function toPromo(
  row: PromoRow,
  usage: { redeemed: number; reserved: number; costPoisha: number },
): Promo {
  return {
    id: row.id,
    code: row.code,
    description: row.description,
    discountType: row.discountType,
    percentBps: row.percentBps,
    amountPoisha: row.amountPoisha,
    minFarePoisha: row.minFarePoisha,
    vehicleTypes: row.vehicleTypes,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    maxRedemptions: row.maxRedemptions,
    perRiderLimit: row.perRiderLimit,
    firstRideOnly: row.firstRideOnly,
    active: row.active,
    ...usage,
    createdAt: row.createdAt.toISOString(),
  }
}

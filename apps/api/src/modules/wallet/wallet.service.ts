import { randomUUID } from 'node:crypto'
import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { WalletEntry } from '@choloo/types'
import { and, desc, eq, sql } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { ledgerEntries, trips, users } from '../../infrastructure/database/schema.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { creditGrantPostings, creditUsePostings } from '../payments/domain/postings.js'
import { LedgerService } from '../payments/ledger.service.js'
import { CREDIT_MEMOS, memoKind } from './memos.js'
import { PromoService } from './promo.service.js'
import { ReferralService } from './referral.service.js'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]
type Reader = Pick<Database, 'select'>
type TripRow = typeof trips.$inferSelect

/**
 * Rider credit: promo, referral and goodwill money that can only pay for rides. It is
 * never cash: no top-ups, no withdrawals, no transfers. The balance is not a column; it
 * is the sum of the rider's `rider_credit` ledger lines, so it can't drift from the books.
 */
@Injectable()
export class WalletService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly promos: PromoService,
    private readonly referrals: ReferralService,
    private readonly audit: AuditService,
  ) {}

  async balance(riderId: string, reader: Reader = this.db): Promise<number> {
    const [row] = await reader
      .select({
        balance: sql<number>`coalesce(sum(CASE ${ledgerEntries.direction} WHEN 'credit' THEN ${ledgerEntries.amountPoisha} ELSE -${ledgerEntries.amountPoisha} END), 0)::int`,
      })
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.account, 'rider_credit'), eq(ledgerEntries.ownerId, riderId)))
    return row?.balance ?? 0
  }

  async history(riderId: string): Promise<WalletEntry[]> {
    const rows = await this.db
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.account, 'rider_credit'), eq(ledgerEntries.ownerId, riderId)))
      .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
      .limit(50)
    return rows.map((row) => ({
      id: row.id,
      amountPoisha: row.direction === 'credit' ? row.amountPoisha : -row.amountPoisha,
      kind: memoKind(row.memo ?? ''),
      memo: row.memo ?? '',
      tripId: row.tripId,
      createdAt: row.createdAt.toISOString(),
    }))
  }

  /** Adds credit inside the caller's transaction (referral rewards, goodwill). */
  async grant(tx: Tx, riderId: string, amountPoisha: number, memo: string): Promise<void> {
    await this.ledger.post(tx, randomUUID(), creditGrantPostings(riderId, amountPoisha), { memo })
  }

  /**
   * Runs inside the transaction that marks a ride completed, before the status changes:
   * redeems the promo, uses the rider's credit (locked, so two rides can't spend the same
   * taka), and pays referral rewards if this is the rider's first ride.
   */
  async settleAtCompletion(tx: Tx, trip: TripRow): Promise<void> {
    // One rider at a time: credit balance reads and writes below are serialised.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, trip.riderId)).for('update')
    await this.promos.redeem(tx, trip.id)

    if (trip.useCredit) {
      const available = await this.balance(trip.riderId, tx)
      const use = Math.min(available, trip.quotedFarePoisha - trip.discountPoisha)
      if (use > 0) {
        await tx.update(trips).set({ creditPoisha: use }).where(eq(trips.id, trip.id))
        await this.ledger.post(tx, randomUUID(), creditUsePostings(trip.riderId, use), {
          tripId: trip.id,
          memo: CREDIT_MEMOS.ride,
        })
      }
    }
    await this.referrals.rewardIfFirstRide(tx, trip.riderId, (riderId, amount, memo) =>
      this.grant(tx, riderId, amount, memo),
    )
  }

  /** Support gives credit to a rider (after a bad ride, say). Audited. */
  async adminGrant(
    admin: AuthUser,
    phone: string,
    amountPoisha: number,
    reason: string,
  ): Promise<number> {
    const [rider] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.phone, phone), eq(users.role, 'rider')))
    if (!rider) throw new NotFoundException('No rider with this number')
    await this.db.transaction(async (tx) => {
      await this.grant(tx, rider.id, amountPoisha, `${CREDIT_MEMOS.goodwill}${reason}`)
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'credit.granted',
          targetType: 'user',
          targetId: rider.id,
          details: { amountPoisha, reason, phone },
        },
        tx,
      )
    })
    return this.balance(rider.id)
  }
}

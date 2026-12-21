import { randomUUID } from 'node:crypto'
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { MIN_PAYOUT_POISHA } from '@choloo/types'
import type {
  AdminPayoutRow,
  DriverBalanceRow,
  DriverEarnings,
  EarningsRange,
  PayoutRequest,
  PayoutRequestInput,
} from '@choloo/types'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { isUniqueViolation } from '../../common/database/errors.js'
import { DATABASE, READ_DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { ledgerEntries, payoutRequests, users } from '../../infrastructure/database/schema.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PushService } from '../notifications/push.service.js'
import { depositPostings, payoutPostings } from '../payments/domain/postings.js'
import { LedgerService } from '../payments/ledger.service.js'
import { QUEST_BONUS_MEMO } from '../quests/quests.service.js'

type Reader = Pick<Database, 'select' | 'execute'>
type PayoutRow = typeof payoutRequests.$inferSelect

/** Days covered by each range, counted in Dhaka calendar days including today. */
const RANGE_DAYS: Record<EarningsRange, number> = { today: 1, week: 7, month: 30 }

/**
 * A driver's balance with Choloo, straight from the ledger:
 *   what we owe them (driver_earnings) − our cash they hold (driver_cash_held).
 */
const BALANCE_SQL = sql<number>`coalesce(sum(
  CASE
    WHEN ${ledgerEntries.account} = 'driver_earnings' AND ${ledgerEntries.direction} = 'credit' THEN ${ledgerEntries.amountPoisha}
    WHEN ${ledgerEntries.account} = 'driver_earnings' THEN -${ledgerEntries.amountPoisha}
    WHEN ${ledgerEntries.account} = 'driver_cash_held' AND ${ledgerEntries.direction} = 'debit' THEN -${ledgerEntries.amountPoisha}
    WHEN ${ledgerEntries.account} = 'driver_cash_held' THEN ${ledgerEntries.amountPoisha}
    ELSE 0
  END), 0)::int`

const PAID_TEXT = {
  bn: { title: 'পেমেন্ট পাঠানো হয়েছে', body: 'আপনার বিকাশে টাকা পাঠানো হয়েছে।' },
  en: { title: 'Payout sent', body: 'Your money has been sent to your bKash.' },
}

/** What drivers earned, what they hold, and money going to and from them. */
@Injectable()
export class EarningsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    /** The earnings report may be a few seconds old; payouts always check the primary. */
    @Inject(READ_DATABASE) private readonly reader: Database,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly push: PushService,
  ) {}

  async balance(driverId: string, reader: Reader = this.db): Promise<number> {
    const [row] = await reader
      .select({ balance: BALANCE_SQL })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.ownerId, driverId),
          inArray(ledgerEntries.account, ['driver_earnings', 'driver_cash_held']),
        ),
      )
    return row?.balance ?? 0
  }

  async summary(driverId: string, range: EarningsRange): Promise<DriverEarnings> {
    const days = RANGE_DAYS[range]
    // Start of the range: midnight in Dhaka, (days − 1) days ago.
    const fromSql = sql`(date_trunc('day', now() AT TIME ZONE 'Asia/Dhaka') - make_interval(days => ${days - 1})) AT TIME ZONE 'Asia/Dhaka'`

    const totals = await this.reader.execute<{
      from: Date
      trips: number
      fares: number
      earned: number
      cash: number
      bonus: number
    }>(sql`
      SELECT ${fromSql} AS "from",
        (SELECT count(*)::int FROM trips WHERE driver_id = ${driverId} AND status = 'completed' AND completed_at >= ${fromSql}) AS trips,
        (SELECT coalesce(sum(quoted_fare_poisha), 0)::int FROM trips WHERE driver_id = ${driverId} AND status = 'completed' AND completed_at >= ${fromSql}) AS fares,
        (SELECT coalesce(sum(amount_poisha), 0)::int FROM ledger_entries
          WHERE owner_id = ${driverId} AND account = 'driver_earnings' AND direction = 'credit' AND trip_id IS NOT NULL AND created_at >= ${fromSql}) AS earned,
        (SELECT coalesce(sum(amount_poisha), 0)::int FROM ledger_entries
          WHERE owner_id = ${driverId} AND account = 'driver_cash_held' AND direction = 'debit' AND created_at >= ${fromSql}) AS cash,
        (SELECT coalesce(sum(amount_poisha), 0)::int FROM ledger_entries
          WHERE owner_id = ${driverId} AND account = 'driver_earnings' AND direction = 'credit' AND trip_id IS NULL
            AND memo LIKE ${QUEST_BONUS_MEMO + '%'} AND created_at >= ${fromSql}) AS bonus`)
    const total = totals.rows[0]!

    const byDay = await this.reader.execute<{ date: string; earned: number; trips: number }>(sql`
      WITH d AS (
        SELECT generate_series(
          date_trunc('day', now() AT TIME ZONE 'Asia/Dhaka') - interval '6 days',
          date_trunc('day', now() AT TIME ZONE 'Asia/Dhaka'),
          interval '1 day')::date AS date
      )
      SELECT to_char(d.date, 'YYYY-MM-DD') AS date,
        coalesce((SELECT sum(amount_poisha) FROM ledger_entries
          WHERE owner_id = ${driverId} AND account = 'driver_earnings' AND direction = 'credit' AND trip_id IS NOT NULL
            AND (created_at AT TIME ZONE 'Asia/Dhaka')::date = d.date), 0)::int AS earned,
        (SELECT count(*) FROM trips WHERE driver_id = ${driverId} AND status = 'completed'
            AND (completed_at AT TIME ZONE 'Asia/Dhaka')::date = d.date)::int AS trips
      FROM d ORDER BY d.date`)

    const recent = await this.reader.execute<{
      trip_id: string
      completed_at: Date
      fare: number
      earned: number
      payment_method: string
    }>(sql`
      SELECT t.id AS trip_id, t.completed_at, t.quoted_fare_poisha AS fare, t.payment_method,
        coalesce((SELECT sum(amount_poisha) FROM ledger_entries l
          WHERE l.trip_id = t.id AND l.owner_id = ${driverId} AND l.account = 'driver_earnings' AND l.direction = 'credit'), 0)::int AS earned
      FROM trips t WHERE t.driver_id = ${driverId} AND t.status = 'completed'
      ORDER BY t.completed_at DESC LIMIT 20`)

    const movements = await this.db
      .select()
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.ownerId, driverId),
          sql`((${ledgerEntries.account} = 'driver_payouts' AND ${ledgerEntries.direction} = 'credit')
            OR (${ledgerEntries.account} = 'driver_cash_held' AND ${ledgerEntries.direction} = 'credit' AND ${ledgerEntries.tripId} IS NULL))`,
        ),
      )
      .orderBy(desc(ledgerEntries.createdAt))
      .limit(20)

    const [pending] = await this.db
      .select()
      .from(payoutRequests)
      .where(and(eq(payoutRequests.driverId, driverId), eq(payoutRequests.status, 'requested')))

    return {
      range,
      from: new Date(total.from).toISOString(),
      trips: total.trips,
      faresPoisha: total.fares,
      earnedPoisha: total.earned,
      commissionPoisha: Math.max(0, total.fares - total.earned),
      bonusPoisha: total.bonus,
      cashCollectedPoisha: total.cash,
      days: byDay.rows.map((row) => ({
        date: row.date,
        earnedPoisha: row.earned,
        trips: row.trips,
      })),
      balancePoisha: await this.balance(driverId, this.reader),
      pendingPayout: pending ? toPayout(pending) : null,
      recent: recent.rows.map((row) => ({
        tripId: row.trip_id,
        completedAt: new Date(row.completed_at).toISOString(),
        farePoisha: row.fare,
        earnedPoisha: row.earned,
        paymentMethod: row.payment_method,
      })),
      movements: movements.map((row) => ({
        id: row.id,
        kind: row.account === 'driver_payouts' ? 'payout' : 'deposit',
        amountPoisha: row.amountPoisha,
        memo: row.memo ?? '',
        createdAt: row.createdAt.toISOString(),
      })),
    }
  }

  async requestPayout(driver: AuthUser, input: PayoutRequestInput): Promise<PayoutRequest> {
    const balance = await this.balance(driver.id)
    if (balance < MIN_PAYOUT_POISHA) {
      throw new UnprocessableEntityException('Your balance is below the smallest payout (৳500)')
    }
    if (input.amountPoisha > balance) {
      throw new UnprocessableEntityException('You can ask for at most your balance')
    }
    try {
      const [row] = await this.db
        .insert(payoutRequests)
        .values({
          driverId: driver.id,
          amountPoisha: input.amountPoisha,
          bkashNumber: input.bkashNumber,
        })
        .returning()
      return toPayout(row!)
    } catch (error) {
      if (isUniqueViolation(error, 'payout_requests_one_open_idx')) {
        throw new ConflictException('You already have a payout request waiting')
      }
      throw error
    }
  }

  // --- Admin

  async listRequests(status: PayoutRow['status'] = 'requested'): Promise<AdminPayoutRow[]> {
    const rows = await this.db
      .select({ request: payoutRequests, name: users.name, phone: users.phone })
      .from(payoutRequests)
      .innerJoin(users, eq(users.id, payoutRequests.driverId))
      .where(eq(payoutRequests.status, status))
      .orderBy(status === 'requested' ? payoutRequests.createdAt : desc(payoutRequests.createdAt))
      .limit(100)
    return Promise.all(
      rows.map(async ({ request, name, phone }) => ({
        ...toPayout(request),
        driver: {
          id: request.driverId,
          name,
          phone,
          balancePoisha: await this.balance(request.driverId),
        },
      })),
    )
  }

  /** Drivers whose balance isn't zero: biggest owed by us first, then those who owe us. */
  async balances(): Promise<DriverBalanceRow[]> {
    const rows = await this.db
      .select({
        driverId: ledgerEntries.ownerId,
        balance: BALANCE_SQL,
        name: users.name,
        phone: users.phone,
      })
      .from(ledgerEntries)
      .innerJoin(users, eq(users.id, ledgerEntries.ownerId))
      .where(inArray(ledgerEntries.account, ['driver_earnings', 'driver_cash_held']))
      .groupBy(ledgerEntries.ownerId, users.name, users.phone)
      .having(sql`${BALANCE_SQL} <> 0`)
      .orderBy(desc(BALANCE_SQL))
      .limit(200)
    return rows.map((row) => ({
      driverId: row.driverId!,
      name: row.name,
      phone: row.phone,
      balancePoisha: row.balance,
    }))
  }

  /**
   * The money was sent by bKash: record it. The request is claimed and the driver's row
   * locked, and the balance is checked again inside the transaction, so the same money
   * can't be paid twice.
   */
  async markPaid(id: string, admin: AuthUser, reference: string): Promise<PayoutRequest> {
    const row = await this.db.transaction(async (tx) => {
      const [request] = await tx
        .update(payoutRequests)
        .set({ status: 'paid', reference, decidedBy: admin.id, decidedAt: new Date() })
        .where(and(eq(payoutRequests.id, id), eq(payoutRequests.status, 'requested')))
        .returning()
      if (!request) throw await this.notOpen(id)
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, request.driverId))
        .for('update')
      if ((await this.balance(request.driverId, tx)) < request.amountPoisha) {
        throw new ConflictException("The driver's balance is now below this amount")
      }
      await this.ledger.post(
        tx,
        randomUUID(),
        payoutPostings(request.driverId, request.amountPoisha),
        {
          memo: `Payout by bKash to ${request.bkashNumber} (TrxID ${reference})`,
        },
      )
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'payout.paid',
          targetType: 'payout',
          targetId: id,
          details: { amountPoisha: request.amountPoisha, reference, driverId: request.driverId },
        },
        tx,
      )
      return request
    })
    await this.push.notifyUsers([row.driverId], (language) => PAID_TEXT[language], {
      kind: 'payout',
    })
    return toPayout(row)
  }

  async reject(id: string, admin: AuthUser, note: string): Promise<PayoutRequest> {
    return this.db.transaction(async (tx) => {
      const [request] = await tx
        .update(payoutRequests)
        .set({ status: 'rejected', note, decidedBy: admin.id, decidedAt: new Date() })
        .where(and(eq(payoutRequests.id, id), eq(payoutRequests.status, 'requested')))
        .returning()
      if (!request) throw await this.notOpen(id)
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'payout.rejected',
          targetType: 'payout',
          targetId: id,
          details: { note },
        },
        tx,
      )
      return toPayout(request)
    })
  }

  /** A driver paid in commission they owed from cash rides. */
  async recordDeposit(
    driverId: string,
    admin: AuthUser,
    amountPoisha: number,
    reference: string,
  ): Promise<number> {
    const [driver] = await this.db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, driverId))
    if (driver?.role !== 'driver') throw new NotFoundException('Driver not found')
    await this.db.transaction(async (tx) => {
      await this.ledger.post(tx, randomUUID(), depositPostings(driverId, amountPoisha), {
        memo: `Deposit by bKash (TrxID ${reference})`,
      })
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'deposit.recorded',
          targetType: 'driver',
          targetId: driverId,
          details: { amountPoisha, reference },
        },
        tx,
      )
    })
    return this.balance(driverId)
  }

  private async notOpen(id: string): Promise<Error> {
    const [row] = await this.db
      .select({ status: payoutRequests.status })
      .from(payoutRequests)
      .where(eq(payoutRequests.id, id))
    return row
      ? new ConflictException(`This request is already ${row.status}`)
      : new NotFoundException('Request not found')
  }
}

function toPayout(row: PayoutRow): PayoutRequest {
  return {
    id: row.id,
    amountPoisha: row.amountPoisha,
    bkashNumber: row.bkashNumber,
    status: row.status,
    reference: row.reference,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  }
}

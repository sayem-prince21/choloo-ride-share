import { randomUUID } from 'node:crypto'
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common'
import type { OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { PaymentMethod, RefundInput, StartedPayment } from '@choloo/types'
import { and, eq, inArray, sql } from 'drizzle-orm'
import type { Env } from '../../config/env.js'
import { isUniqueViolation } from '../../common/database/errors.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { paymentRefunds, payments, trips, users } from '../../infrastructure/database/schema.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import type { OutboxEvent } from '../../infrastructure/outbox/outbox.service.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { TripsService } from '../trips/trips.service.js'
import { refundPostings, tripPaymentPostings } from './domain/postings.js'
import { LedgerService } from './ledger.service.js'
import { BkashProvider } from './providers/bkash.provider.js'
import { ProviderError } from './providers/payment-provider.js'
import { BreakerRegistry } from '../../infrastructure/resilience/breaker-registry.js'
import { CircuitOpenError } from '../../infrastructure/resilience/circuit-breaker.js'
import type { CircuitBreaker } from '../../infrastructure/resilience/circuit-breaker.js'

const GATEWAY_DOWN = 'The payment service is not answering; try again later or pay cash'
import type { PaymentProvider } from './providers/payment-provider.js'
import { SslcommerzProvider } from './providers/sslcommerz.provider.js'

export const PAYMENT_PROVIDERS = Symbol('PAYMENT_PROVIDERS')
export type Providers = { bkash: BkashProvider | null; card: SslcommerzProvider | null }

const PAYMENT_CHANGED = 'payment.changed'
type PaymentRow = typeof payments.$inferSelect

export type PaymentOutcome = 'paid' | 'failed' | 'cancelled'

/**
 * Takes payments for completed trips and keeps the books.
 *
 * - Cash trips are recorded as paid when the trip completes (an outbox event from trips).
 * - Online payments start after completion; the provider's confirmation is verified
 *   server to server before anything is marked paid.
 * - Every captured payment posts a balanced ledger transaction in the same database
 *   transaction that marks it paid, so books and payments can't disagree.
 */
@Injectable()
export class PaymentsService implements OnModuleInit {
  private readonly logger = new Logger('Payments')

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PAYMENT_PROVIDERS) private readonly providers: Providers,
    private readonly config: ConfigService<Env, true>,
    private readonly ledger: LedgerService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly trips: TripsService,
    private readonly breakers: BreakerRegistry,
  ) {}

  /**
   * One breaker per gateway. Only starting a payment and refunds go through it: confirming
   * a payment the rider already made (bKash execute, SSLCommerz validation) is always tried.
   */
  private breakerFor(provider: PaymentProvider): CircuitBreaker {
    return this.breakers.get(`payment:${provider.name}`, {
      failureThreshold: this.config.get('BREAKER_FAILURE_THRESHOLD', { infer: true }),
      openMs: this.config.get('BREAKER_OPEN_SECONDS', { infer: true }) * 1000,
    })
  }

  onModuleInit(): void {
    this.outbox.register<{ tripId: string }>('trip.completed', (event) =>
      this.onTripCompleted(event),
    )
    this.outbox.register<{ tripId: string }>(PAYMENT_CHANGED, ({ payload }) =>
      this.trips.republish(payload.tripId),
    )
  }

  /** Which online methods are configured right now. */
  available(method: PaymentMethod): boolean {
    if (method === 'cash') return true
    if (method === 'bkash') return this.providers.bkash !== null
    if (method === 'card') return this.providers.card !== null
    return false
  }

  // ---- Cash

  private async onTripCompleted({ payload }: OutboxEvent<{ tripId: string }>): Promise<void> {
    const trip = await this.findTrip(payload.tripId)
    // Promo and credit paid for all of it: nothing to collect.
    if (amountDue(trip) === 0)
      return this.settleQuietly(trip, 'credit', 'Covered by promo and credit')
    if (trip.paymentMethod === 'cash')
      return this.settleQuietly(trip, 'cash', 'Cash collected by driver')
  }

  private async settleQuietly(
    trip: TripRow,
    method: 'cash' | 'credit',
    memo: string,
  ): Promise<void> {
    try {
      await this.recordSettlement(trip, method, memo)
    } catch (error) {
      // Delivered twice: the first delivery already recorded it.
      if (error instanceof ConflictException) return
      throw error
    }
  }

  /** The driver confirms cash for a trip that was meant to be paid online. */
  async driverReceivedCash(tripId: string, driver: AuthUser): Promise<void> {
    const trip = await this.findTrip(tripId)
    if (trip.driverId !== driver.id) throw new NotFoundException('Trip not found')
    if (trip.status !== 'completed') throw new ConflictException('The trip is not completed yet')
    await this.recordSettlement(trip, 'cash', 'Cash received instead of online payment')
  }

  /**
   * Records how a finished ride was settled: cash the driver collected (fare − discount −
   * credit), or `credit` when promo and credit covered everything.
   */
  private async recordSettlement(
    trip: TripRow,
    method: 'cash' | 'credit',
    memo: string,
  ): Promise<void> {
    if (!trip.driverId) return
    const driverId = trip.driverId
    const due = amountDue(trip)
    try {
      await this.db.transaction(async (tx) => {
        const [payment] = await tx
          .insert(payments)
          .values({
            tripId: trip.id,
            payerId: trip.riderId,
            method,
            provider: method === 'cash' ? 'cash' : 'internal',
            // For `credit`, the value promo and credit put in, so the row is never zero.
            amountPoisha: method === 'cash' ? due : trip.discountPoisha + trip.creditPoisha,
            status: 'captured',
          })
          .returning({ id: payments.id })
        if (!payment) throw new Error('No payment row')
        // Any unfinished online attempt is void now.
        await tx
          .update(payments)
          .set({ status: 'cancelled', updatedAt: new Date() })
          .where(and(eq(payments.tripId, trip.id), eq(payments.status, 'pending')))
        await this.ledger.post(
          tx,
          payment.id,
          tripPaymentPostings({
            farePoisha: trip.quotedFarePoisha,
            discountPoisha: trip.discountPoisha,
            creditPoisha: trip.creditPoisha,
            riderId: trip.riderId,
            commissionBps: this.commissionBps,
            driverId,
            online: false,
          }),
          { tripId: trip.id, paymentId: payment.id, memo },
        )
        await this.outbox.add(tx, PAYMENT_CHANGED, trip.id, { tripId: trip.id })
      })
      this.outbox.nudge()
    } catch (error) {
      // The trip is already paid (the one-settled-payment index): nothing to do.
      if (isUniqueViolation(error, 'payments_one_settled_per_trip_idx')) {
        throw new ConflictException('This trip is already paid')
      }
      throw error
    }
  }

  // ---- Online

  async start(rider: AuthUser, tripId: string, method: 'bkash' | 'card'): Promise<StartedPayment> {
    const provider = this.providerFor(method)
    const trip = await this.findTrip(tripId)
    if (trip.riderId !== rider.id) throw new NotFoundException('Trip not found')
    if (trip.status !== 'completed')
      throw new ConflictException('You can pay once the trip is completed')
    if (await this.settledPayment(tripId)) throw new ConflictException('This trip is already paid')
    const due = amountDue(trip)
    if (due === 0) throw new ConflictException('Promo and credit already paid for this trip')
    // The gateway has been failing: say so at once instead of making the rider wait.
    const breaker = this.breakerFor(provider)
    if (!breaker.available) throw new ServiceUnavailableException(GATEWAY_DOWN)

    const [payer] = await this.db
      .select({ phone: users.phone })
      .from(users)
      .where(eq(users.id, rider.id))
    const paymentId = randomUUID()
    await this.db.transaction(async (tx) => {
      // Only the newest attempt counts; earlier unfinished ones are void.
      await tx
        .update(payments)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(and(eq(payments.tripId, tripId), eq(payments.status, 'pending')))
      await tx.insert(payments).values({
        id: paymentId,
        tripId,
        payerId: rider.id,
        method,
        provider: provider.name,
        amountPoisha: due,
        status: 'pending',
      })
    })

    try {
      const checkout = await breaker.run(() =>
        provider.createCheckout({
          paymentId,
          amountPoisha: due,
          payerPhone: payer?.phone ?? '',
        }),
      )
      await this.db
        .update(payments)
        .set({ providerRef: checkout.providerRef, updatedAt: new Date() })
        .where(eq(payments.id, paymentId))
      return { paymentId, redirectUrl: checkout.redirectUrl }
    } catch (error) {
      await this.fail(paymentId, error instanceof Error ? error.message : String(error))
      if (error instanceof ProviderError || error instanceof CircuitOpenError) {
        throw new ServiceUnavailableException(GATEWAY_DOWN)
      }
      throw error
    }
  }

  /** bKash sent the rider back. Nothing in the URL is trusted; our server executes. */
  async completeBkash(
    ourPaymentId: string,
    bkashPaymentId: string,
    status: string,
  ): Promise<PaymentOutcome> {
    const provider = this.providerFor('bkash') as BkashProvider
    const payment = await this.findPayment(ourPaymentId)
    if (payment.provider !== 'bkash' || payment.providerRef !== bkashPaymentId) {
      throw new NotFoundException('Payment not found')
    }
    if (payment.status === 'captured') return 'paid'
    if (status !== 'success') {
      await this.fail(payment.id, `bKash: ${status}`, status === 'cancel' ? 'cancelled' : 'failed')
      return status === 'cancel' ? 'cancelled' : 'failed'
    }
    const result = await provider.execute(bkashPaymentId)
    if (!result.completed) {
      await this.fail(payment.id, `bKash execute: ${result.message}`)
      return 'failed'
    }
    if (result.invoice !== payment.id) {
      await this.fail(payment.id, `bKash invoice mismatch: ${result.invoice}`)
      return 'failed'
    }
    return this.capture(payment.id, result.amountPoisha, { trxId: result.trxId ?? '' })
  }

  /** IPN (server to server) or the rider's browser returning. Same strict checks for both. */
  async completeSslcommerz(body: Record<string, unknown>): Promise<PaymentOutcome> {
    const provider = this.providerFor('card') as SslcommerzProvider
    if (!provider.isSigned(body)) {
      this.logger.warn('SSLCommerz message with a bad signature was ignored')
      return 'failed'
    }
    const tranId = typeof body['tran_id'] === 'string' ? body['tran_id'] : ''
    const payment = await this.findPayment(tranId)
    if (payment.provider !== 'sslcommerz') throw new NotFoundException('Payment not found')
    if (payment.status === 'captured') return 'paid'

    const status = String(body['status'] ?? '')
    if (status === 'FAILED' || status === 'CANCELLED') {
      await this.fail(
        payment.id,
        `SSLCommerz: ${status}`,
        status === 'CANCELLED' ? 'cancelled' : 'failed',
      )
      return status === 'CANCELLED' ? 'cancelled' : 'failed'
    }
    const valId = typeof body['val_id'] === 'string' ? body['val_id'] : ''
    if (!valId) return 'failed'
    const validation = await provider.validate(valId)
    if (!validation.valid || validation.tranId !== payment.id || validation.currency !== 'BDT') {
      await this.fail(payment.id, `SSLCommerz validation: ${validation.status}`)
      return 'failed'
    }
    return this.capture(payment.id, validation.amountPoisha, {
      valId,
      bankTranId: validation.bankTranId ?? '',
    })
  }

  /** pending → captured, once. The amount the provider took must equal what we asked. */
  private async capture(
    paymentId: string,
    providerAmount: number | null,
    meta: Record<string, string>,
  ): Promise<PaymentOutcome> {
    const outcome = await this.db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .for('update')
      if (!payment) throw new NotFoundException('Payment not found')
      if (payment.status === 'captured') return 'paid' as const
      if (payment.status !== 'pending') return 'failed' as const
      if (providerAmount !== payment.amountPoisha) {
        await tx
          .update(payments)
          .set({
            status: 'failed',
            failureReason: `Amount mismatch: provider ${providerAmount}, expected ${payment.amountPoisha}`,
            providerMeta: meta,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, paymentId))
        this.logger.error(
          `Payment ${paymentId}: provider amount ${providerAmount} ≠ ${payment.amountPoisha}`,
        )
        return 'failed' as const
      }
      const [trip] = await tx.select().from(trips).where(eq(trips.id, payment.tripId))
      if (!trip?.driverId) throw new Error(`Trip ${payment.tripId} has no driver`)
      await tx
        .update(payments)
        .set({ status: 'captured', providerMeta: meta, updatedAt: new Date() })
        .where(eq(payments.id, paymentId))
      await this.ledger.post(
        tx,
        payment.id,
        tripPaymentPostings({
          farePoisha: trip.quotedFarePoisha,
          discountPoisha: trip.discountPoisha,
          creditPoisha: trip.creditPoisha,
          riderId: trip.riderId,
          commissionBps: this.commissionBps,
          driverId: trip.driverId,
          online: true,
        }),
        { tripId: trip.id, paymentId: payment.id, memo: `Paid by ${payment.method}` },
      )
      await this.outbox.add(tx, PAYMENT_CHANGED, trip.id, { tripId: trip.id })
      return 'paid' as const
    })
    this.outbox.nudge()
    return outcome
  }

  private async fail(paymentId: string, reason: string, status: 'failed' | 'cancelled' = 'failed') {
    await this.db
      .update(payments)
      .set({ status, failureReason: reason.slice(0, 500), updatedAt: new Date() })
      .where(and(eq(payments.id, paymentId), eq(payments.status, 'pending')))
  }

  // ---- Refunds (admin)

  /**
   * 1. Reserve: a `pending` refund row is written while the payment row is locked, so two
   *    refunds can't together exceed what was paid.
   * 2. Ask the provider.
   * 3. Settle: mark the refund, update the payment and post the reversal to the ledger.
   * A crash between 2 and 3 leaves a `pending` refund for an operator to check.
   */
  async refund(admin: AuthUser, paymentId: string, input: RefundInput): Promise<void> {
    const refundId = randomUUID()
    const payment = await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update')
      if (!row) throw new NotFoundException('Payment not found')
      if (row.provider === 'cash') {
        throw new UnprocessableEntityException('Cash payments are refunded in person, not here')
      }
      if (row.provider === 'internal') {
        throw new UnprocessableEntityException(
          'This ride was paid by promo and credit; give credit instead',
        )
      }
      if (!['captured', 'partially_refunded'].includes(row.status)) {
        throw new ConflictException(`A ${row.status} payment can't be refunded`)
      }
      const [reserved] = await tx
        .select({ total: sql<number>`coalesce(sum(${paymentRefunds.amountPoisha}), 0)::int` })
        .from(paymentRefunds)
        .where(
          and(
            eq(paymentRefunds.paymentId, paymentId),
            inArray(paymentRefunds.status, ['pending', 'succeeded']),
          ),
        )
      const left = row.amountPoisha - (reserved?.total ?? 0)
      if (input.amountPoisha > left) {
        throw new UnprocessableEntityException(`At most ${left} poisha can still be refunded`)
      }
      await tx.insert(paymentRefunds).values({
        id: refundId,
        paymentId,
        amountPoisha: input.amountPoisha,
        reason: input.reason,
        requestedBy: admin.id,
      })
      return row
    })

    const provider = payment.provider === 'bkash' ? this.providers.bkash : this.providers.card
    if (!provider) throw new ServiceUnavailableException('This payment provider is not configured')
    let providerRef: string
    try {
      providerRef = await this.breakerFor(provider).run(() =>
        provider.refund({
          refundId,
          amountPoisha: input.amountPoisha,
          reason: input.reason,
          providerRef: payment.providerRef ?? '',
          providerMeta: payment.providerMeta,
        }),
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      await this.db
        .update(paymentRefunds)
        .set({ status: 'failed', failureReason: message.slice(0, 500), updatedAt: new Date() })
        .where(eq(paymentRefunds.id, refundId))
      throw new ServiceUnavailableException(`The provider refused the refund: ${message}`)
    }

    await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update')
      const [trip] = await tx.select().from(trips).where(eq(trips.id, payment.tripId))
      if (!row || !trip?.driverId) throw new Error('Payment or trip vanished during refund')
      const refunded = row.refundedPoisha + input.amountPoisha
      await tx
        .update(paymentRefunds)
        .set({ status: 'succeeded', providerRef, updatedAt: new Date() })
        .where(eq(paymentRefunds.id, refundId))
      await tx
        .update(payments)
        .set({
          refundedPoisha: refunded,
          status: refunded === row.amountPoisha ? 'refunded' : 'partially_refunded',
          updatedAt: new Date(),
        })
        .where(eq(payments.id, paymentId))
      await this.ledger.post(
        tx,
        refundId,
        refundPostings({
          refundPoisha: input.amountPoisha,
          // The driver's share and commission were set from the full fare.
          farePoisha: trip.quotedFarePoisha,
          commissionBps: this.commissionBps,
          driverId: trip.driverId,
        }),
        { tripId: trip.id, paymentId, memo: `Refund: ${input.reason}` },
      )
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'payment.refunded',
          targetType: 'payment',
          targetId: paymentId,
          details: { amountPoisha: input.amountPoisha, reason: input.reason, providerRef },
        },
        tx,
      )
      await this.outbox.add(tx, PAYMENT_CHANGED, trip.id, { tripId: trip.id })
    })
    this.outbox.nudge()
  }

  // ---- helpers

  private get commissionBps(): number {
    return this.config.get('PLATFORM_COMMISSION_BPS', { infer: true })
  }

  private providerFor(method: 'bkash' | 'card'): PaymentProvider {
    const provider = this.providers[method]
    if (!provider)
      throw new UnprocessableEntityException(`${method} payments are not available right now`)
    return provider
  }

  private async settledPayment(tripId: string): Promise<PaymentRow | null> {
    const [row] = await this.db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.tripId, tripId),
          inArray(payments.status, ['authorized', 'captured', 'partially_refunded', 'refunded']),
        ),
      )
      .limit(1)
    return row ?? null
  }

  private async findTrip(tripId: string) {
    const [trip] = await this.db.select().from(trips).where(eq(trips.id, tripId)).limit(1)
    if (!trip) throw new NotFoundException('Trip not found')
    return trip
  }

  private async findPayment(paymentId: string): Promise<PaymentRow> {
    if (!/^[0-9a-f-]{36}$/i.test(paymentId)) throw new NotFoundException('Payment not found')
    const [payment] = await this.db
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1)
    if (!payment) throw new NotFoundException('Payment not found')
    return payment
  }
}

type TripRow = typeof trips.$inferSelect

/** What the rider still pays after promo and credit. */
function amountDue(trip: TripRow): number {
  return trip.quotedFarePoisha - trip.discountPoisha - trip.creditPoisha
}

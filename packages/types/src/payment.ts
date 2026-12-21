import { z } from 'zod'

/** `credit` is internal: promo and rider credit covered the whole fare. Riders can't pick it. */
export const PAYMENT_METHODS = ['cash', 'bkash', 'nagad', 'card', 'credit'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const PAYMENT_STATUSES = [
  'pending',
  'authorized',
  'captured',
  'failed',
  'cancelled',
  'refunded',
  'partially_refunded',
] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

/**
 * Accounts of the double-entry ledger. Every money movement is one transaction of two
 * or more entries whose debits equal their credits (the database enforces this).
 * Accounts that belong to a person carry that person's id as the owner.
 */
export const LEDGER_ACCOUNTS = [
  /** Fares riders owe or have paid for trips (owner: rider). */
  'rider_fares',
  /** What the platform owes a driver for completed trips (owner: driver). */
  'driver_earnings',
  /** Cash a driver collected from riders on the platform's behalf (owner: driver). */
  'driver_cash_held',
  /** Money sent out to drivers (bKash/bank withdrawals) (owner: driver). */
  'driver_payouts',
  /** Platform commission income. */
  'platform_commission',
  /** Money held by a payment provider (bKash, SSLCommerz) not yet settled to us. */
  'provider_clearing',
  /** Promotions, referral bonuses and incentives the platform pays for. */
  'platform_promotions',
  /** Ride credit a rider holds (promo, referral, goodwill). Spendable on rides only (owner: rider). */
  'rider_credit',
] as const
export type LedgerAccount = (typeof LEDGER_ACCOUNTS)[number]

export const LEDGER_DIRECTIONS = ['debit', 'credit'] as const
export type LedgerDirection = (typeof LEDGER_DIRECTIONS)[number]

/** Methods that can be chosen today. Nagad comes later behind the same interface. */
export const AVAILABLE_PAYMENT_METHODS = ['cash', 'bkash', 'card'] as const

/** POST /trips/:id/payments: start paying a completed trip online. */
export const StartPaymentSchema = z.object({
  method: z.enum(['bkash', 'card']),
})
export type StartPaymentInput = z.infer<typeof StartPaymentSchema>

export interface StartedPayment {
  paymentId: string
  /** Open this in a browser; the provider's page takes the payment. */
  redirectUrl: string
}

/** POST /admin/payments/:id/refund. */
export const RefundSchema = z.object({
  amountPoisha: z.number().int().positive(),
  reason: z.string().trim().min(5).max(300),
})
export type RefundInput = z.infer<typeof RefundSchema>

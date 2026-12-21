import { z } from 'zod'
import { BdPhoneSchema } from './user.js'

/** Smallest payout a driver can ask for (৳500), so transfer fees stay small. */
export const MIN_PAYOUT_POISHA = 50_000

export const EARNINGS_RANGES = ['today', 'week', 'month'] as const
export type EarningsRange = (typeof EARNINGS_RANGES)[number]

export const EarningsQuerySchema = z.object({ range: z.enum(EARNINGS_RANGES).default('week') })
export type EarningsQuery = z.infer<typeof EarningsQuerySchema>

export interface DriverEarnings {
  range: EarningsRange
  /** Start of the range, Dhaka time (ISO). */
  from: string
  trips: number
  /** Full fares of the range's rides. */
  faresPoisha: number
  /** The driver's share of those fares (after commission, before any refund). */
  earnedPoisha: number
  commissionPoisha: number
  /** Quest bonuses paid in the range (on top of ride earnings). */
  bonusPoisha: number
  /** Cash the driver took from riders in the range. */
  cashCollectedPoisha: number
  /** Last 7 days, oldest first (Dhaka calendar days). */
  days: { date: string; earnedPoisha: number; trips: number }[]
  /**
   * Positive: Choloo owes the driver this much (payout). Negative: the driver owes Choloo
   * (commission on cash rides), to pay in by bKash.
   */
  balancePoisha: number
  pendingPayout: PayoutRequest | null
  recent: {
    tripId: string
    completedAt: string
    farePoisha: number
    earnedPoisha: number
    paymentMethod: string
  }[]
  movements: {
    id: number
    kind: 'payout' | 'deposit'
    amountPoisha: number
    memo: string
    createdAt: string
  }[]
}

export const PayoutRequestSchema = z.object({
  amountPoisha: z.number().int().min(MIN_PAYOUT_POISHA).max(10_000_000),
  /** bKash personal number to send to. */
  bkashNumber: BdPhoneSchema,
})
export type PayoutRequestInput = z.infer<typeof PayoutRequestSchema>

export const PAYOUT_STATUSES = ['requested', 'paid', 'rejected'] as const
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number]

export interface PayoutRequest {
  id: string
  amountPoisha: number
  bkashNumber: string
  status: PayoutStatus
  /** bKash transaction ID once paid. */
  reference: string | null
  note: string | null
  createdAt: string
  decidedAt: string | null
}

/** Admin: the payout was sent; record the bKash transaction ID. */
export const MarkPayoutPaidSchema = z.object({ reference: z.string().trim().min(4).max(40) })
export type MarkPayoutPaidInput = z.infer<typeof MarkPayoutPaidSchema>

export const RejectPayoutSchema = z.object({ note: z.string().trim().min(3).max(300) })
export type RejectPayoutInput = z.infer<typeof RejectPayoutSchema>

/** Admin: a driver paid in what they owed (commission on cash rides). */
export const RecordDepositSchema = z.object({
  amountPoisha: z.number().int().min(100).max(10_000_000),
  reference: z.string().trim().min(4).max(40),
})
export type RecordDepositInput = z.infer<typeof RecordDepositSchema>

export interface AdminPayoutRow extends PayoutRequest {
  driver: { id: string; name: string | null; phone: string; balancePoisha: number }
}

export interface DriverBalanceRow {
  driverId: string
  name: string | null
  phone: string
  balancePoisha: number
}

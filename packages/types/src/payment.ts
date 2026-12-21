export const PAYMENT_METHODS = ['cash', 'bkash', 'nagad', 'card'] as const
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
] as const
export type LedgerAccount = (typeof LEDGER_ACCOUNTS)[number]

export const LEDGER_DIRECTIONS = ['debit', 'credit'] as const
export type LedgerDirection = (typeof LEDGER_DIRECTIONS)[number]

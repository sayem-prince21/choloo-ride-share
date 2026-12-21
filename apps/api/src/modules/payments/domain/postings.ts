import type { LedgerAccount, LedgerDirection } from '@choloo/types'
import { commissionOf } from './money.js'

export interface Posting {
  account: LedgerAccount
  direction: LedgerDirection
  amountPoisha: number
  /** Set for accounts that belong to a person. */
  ownerId: string | null
}

/**
 * What a completed, paid trip does to the books.
 *
 * Cash: the driver holds the whole fare, owes us the commission.
 *   debit  driver_cash_held (driver)   fare
 *   credit driver_earnings  (driver)   fare − commission
 *   credit platform_commission         commission
 *   → driver's balance (earnings − cash held) = −commission: they owe it to us.
 *
 * Online (bKash, card): the provider holds the fare until it settles to us.
 *   debit  provider_clearing           fare
 *   credit driver_earnings  (driver)   fare − commission
 *   credit platform_commission         commission
 *   → we owe the driver fare − commission.
 */
export function tripPaymentPostings(input: {
  farePoisha: number
  commissionBps: number
  driverId: string
  online: boolean
}): Posting[] {
  const { farePoisha, commissionBps, driverId, online } = input
  const commission = commissionOf(farePoisha, commissionBps)
  const postings: Posting[] = [
    online
      ? {
          account: 'provider_clearing',
          direction: 'debit',
          amountPoisha: farePoisha,
          ownerId: null,
        }
      : {
          account: 'driver_cash_held',
          direction: 'debit',
          amountPoisha: farePoisha,
          ownerId: driverId,
        },
    {
      account: 'driver_earnings',
      direction: 'credit',
      amountPoisha: farePoisha - commission,
      ownerId: driverId,
    },
    {
      account: 'platform_commission',
      direction: 'credit',
      amountPoisha: commission,
      ownerId: null,
    },
  ]
  return postings.filter((posting) => posting.amountPoisha > 0)
}

/**
 * Refunding part of an online payment. The driver's share and our commission are
 * reduced in proportion, and the money leaves the provider.
 */
export function refundPostings(input: {
  refundPoisha: number
  farePoisha: number
  commissionBps: number
  driverId: string
}): Posting[] {
  const { refundPoisha, farePoisha, commissionBps, driverId } = input
  if (refundPoisha <= 0 || refundPoisha > farePoisha) throw new RangeError('Bad refund amount')
  const commission = commissionOf(farePoisha, commissionBps)
  // Share of the refund that comes out of the commission, rounded half up.
  const fromCommission = Math.floor((refundPoisha * commission * 2 + farePoisha) / (2 * farePoisha))
  const postings: Posting[] = [
    {
      account: 'driver_earnings',
      direction: 'debit',
      amountPoisha: refundPoisha - fromCommission,
      ownerId: driverId,
    },
    {
      account: 'platform_commission',
      direction: 'debit',
      amountPoisha: fromCommission,
      ownerId: null,
    },
    {
      account: 'provider_clearing',
      direction: 'credit',
      amountPoisha: refundPoisha,
      ownerId: null,
    },
  ]
  return postings.filter((posting) => posting.amountPoisha > 0)
}

export function isBalanced(postings: Posting[]): boolean {
  let total = 0
  for (const posting of postings) {
    total += posting.direction === 'debit' ? posting.amountPoisha : -posting.amountPoisha
  }
  return total === 0
}

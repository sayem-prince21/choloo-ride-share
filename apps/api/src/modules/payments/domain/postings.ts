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
 * What a completed, paid trip does to the books. The driver's share and our commission
 * always come from the full fare F; a promo discount D is paid by the platform, and
 * rider credit C was already moved into `rider_fares` when the ride ended
 * (`creditUsePostings`). The rider pays the rest, P = F − D − C.
 *
 * Cash: the driver holds P and owes us the commission.
 *   debit  driver_cash_held (driver)   P
 *   debit  rider_fares      (rider)    C   (credit set aside for this ride)
 *   debit  platform_promotions         D
 *   credit driver_earnings  (driver)   F − commission
 *   credit platform_commission         commission
 *
 * Online (bKash, card): the provider holds P until it settles to us.
 *   debit  provider_clearing           P   (instead of driver_cash_held)
 *   … the rest as above.
 *
 * Fully covered (P = 0): only the C and D lines.
 */
export function tripPaymentPostings(input: {
  farePoisha: number
  commissionBps: number
  driverId: string
  online: boolean
  discountPoisha?: number
  creditPoisha?: number
  riderId?: string
}): Posting[] {
  const { farePoisha, commissionBps, driverId, online } = input
  const discount = input.discountPoisha ?? 0
  const credit = input.creditPoisha ?? 0
  const paid = farePoisha - discount - credit
  if (discount < 0 || credit < 0 || paid < 0)
    throw new RangeError('Discount and credit exceed the fare')
  if (credit > 0 && !input.riderId) throw new Error('Rider credit needs the rider')
  const commission = commissionOf(farePoisha, commissionBps)
  const postings: Posting[] = [
    online
      ? { account: 'provider_clearing', direction: 'debit', amountPoisha: paid, ownerId: null }
      : { account: 'driver_cash_held', direction: 'debit', amountPoisha: paid, ownerId: driverId },
    {
      account: 'rider_fares',
      direction: 'debit',
      amountPoisha: credit,
      ownerId: input.riderId ?? null,
    },
    { account: 'platform_promotions', direction: 'debit', amountPoisha: discount, ownerId: null },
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

/** Credit given to a rider (referral, goodwill), paid for by the platform. */
export function creditGrantPostings(riderId: string, amountPoisha: number): Posting[] {
  if (amountPoisha <= 0) throw new RangeError('Bad credit amount')
  return [
    { account: 'platform_promotions', direction: 'debit', amountPoisha, ownerId: null },
    { account: 'rider_credit', direction: 'credit', amountPoisha, ownerId: riderId },
  ]
}

/**
 * When a ride ends, the rider's credit used for it moves into `rider_fares`, where the
 * trip's payment postings pick it up. Done at once so the same credit can't pay twice.
 */
export function creditUsePostings(riderId: string, amountPoisha: number): Posting[] {
  if (amountPoisha <= 0) throw new RangeError('Bad credit amount')
  return [
    { account: 'rider_credit', direction: 'debit', amountPoisha, ownerId: riderId },
    { account: 'rider_fares', direction: 'credit', amountPoisha, ownerId: riderId },
  ]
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

/**
 * Paying a driver what Choloo owes them (sent by bKash):
 *   debit  driver_earnings (driver)  amount   (we owe them less)
 *   credit driver_payouts  (driver)  amount   (money gone out to them)
 */
export function payoutPostings(driverId: string, amountPoisha: number): Posting[] {
  if (amountPoisha <= 0) throw new RangeError('Bad payout amount')
  return [
    { account: 'driver_earnings', direction: 'debit', amountPoisha, ownerId: driverId },
    { account: 'driver_payouts', direction: 'credit', amountPoisha, ownerId: driverId },
  ]
}

/**
 * A driver paying in commission they owe from cash rides (to our bKash merchant account):
 *   debit  provider_clearing          amount   (money arriving with the provider)
 *   credit driver_cash_held (driver)  amount   (they hold less of our money)
 */
export function depositPostings(driverId: string, amountPoisha: number): Posting[] {
  if (amountPoisha <= 0) throw new RangeError('Bad deposit amount')
  return [
    { account: 'provider_clearing', direction: 'debit', amountPoisha, ownerId: null },
    { account: 'driver_cash_held', direction: 'credit', amountPoisha, ownerId: driverId },
  ]
}

/**
 * A quest bonus: Choloo adds to what it owes the driver.
 *   debit  platform_promotions        amount
 *   credit driver_earnings (driver)   amount
 */
export function questBonusPostings(driverId: string, amountPoisha: number): Posting[] {
  if (amountPoisha <= 0) throw new RangeError('Bad bonus amount')
  return [
    { account: 'platform_promotions', direction: 'debit', amountPoisha, ownerId: null },
    { account: 'driver_earnings', direction: 'credit', amountPoisha, ownerId: driverId },
  ]
}

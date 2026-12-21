import { describe, expect, it } from 'vitest'
import { promoDiscount, promoProblem } from './promo-rules.js'
import type { PromoContext, PromoTerms } from './promo-rules.js'

const promo: PromoTerms = {
  discountType: 'percent',
  percentBps: 2000,
  amountPoisha: 5000,
  minFarePoisha: 10_000,
  vehicleTypes: ['bike'],
  startsAt: new Date('2026-12-01T00:00:00Z'),
  endsAt: new Date('2027-01-01T00:00:00Z'),
  maxRedemptions: 100,
  perRiderLimit: 1,
  firstRideOnly: false,
  active: true,
}
const ok: PromoContext = {
  farePoisha: 15_000,
  vehicleType: 'bike',
  now: new Date('2026-12-21T00:00:00Z'),
  riderCompletedRides: 3,
  riderUses: 0,
  totalUses: 10,
}

describe('promoDiscount', () => {
  it('percent: rounds down and stops at the cap', () => {
    expect(promoDiscount(promo, 15_001)).toBe(3000)
    expect(promoDiscount(promo, 100_000)).toBe(5000)
  })
  it('flat: never more than the fare', () => {
    expect(
      promoDiscount({ discountType: 'flat', percentBps: null, amountPoisha: 5000 }, 3000),
    ).toBe(3000)
    expect(
      promoDiscount({ discountType: 'flat', percentBps: null, amountPoisha: 5000 }, 9000),
    ).toBe(5000)
  })
})

describe('promoProblem', () => {
  it('accepts a good ride', () => expect(promoProblem(promo, ok)).toBeNull())
  it.each([
    ['not_found', { ...promo, active: false }, ok],
    ['not_started', promo, { ...ok, now: new Date('2026-11-30T00:00:00Z') }],
    ['expired', promo, { ...ok, now: new Date('2027-01-01T00:00:00Z') }],
    ['vehicle', promo, { ...ok, vehicleType: 'car' as const }],
    ['min_fare', promo, { ...ok, farePoisha: 9999 }],
    ['first_ride_only', { ...promo, firstRideOnly: true }, ok],
    ['already_used', promo, { ...ok, riderUses: 1 }],
    ['used_up', promo, { ...ok, totalUses: 100 }],
  ] as const)('%s', (problem, terms, context) => {
    expect(promoProblem(terms, context)).toBe(problem)
  })
  it('no vehicle list means every vehicle', () => {
    expect(promoProblem({ ...promo, vehicleTypes: [] }, { ...ok, vehicleType: 'car' })).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { commissionOf, poishaToTakaString, takaStringToPoisha } from './money.js'
import {
  creditGrantPostings,
  creditUsePostings,
  depositPostings,
  isBalanced,
  payoutPostings,
  questBonusPostings,
  refundPostings,
  tripPaymentPostings,
} from './postings.js'
import type { Posting } from './postings.js'
import { isValidSslcommerzSignature, signLikeSslcommerz } from './sslcommerz-signature.js'

describe('money', () => {
  it('formats and parses taka without floating point', () => {
    expect(poishaToTakaString(11350)).toBe('113.50')
    expect(poishaToTakaString(5)).toBe('0.05')
    expect(takaStringToPoisha('113.5')).toBe(11350)
    expect(takaStringToPoisha('113.50')).toBe(11350)
    expect(takaStringToPoisha('113')).toBe(11300)
    expect(takaStringToPoisha('0.07')).toBe(7)
    // 0.1 + 0.2 style traps: digits are read, not floats.
    expect(takaStringToPoisha('1234567.89')).toBe(123456789)
  })

  it('rejects anything that is not a plain amount', () => {
    for (const bad of ['-5', '1.234', 'abc', '', '1e3', ' 1. ', null, undefined]) {
      expect(takaStringToPoisha(bad)).toBeNull()
    }
  })

  it('rounds commission half up in whole poisha', () => {
    expect(commissionOf(11300, 2000)).toBe(2260)
    expect(commissionOf(11301, 2000)).toBe(2260) // 2260.2
    expect(commissionOf(11303, 2000)).toBe(2261) // 2260.6
    expect(commissionOf(10, 2500)).toBe(3) // 2.5 → 3
  })
})

describe('ledger postings', () => {
  it('balances for cash and online trips, any fare', () => {
    for (const fare of [1, 99, 4000, 11300, 11303, 987654]) {
      for (const online of [true, false]) {
        const postings = tripPaymentPostings({
          farePoisha: fare,
          commissionBps: 2000,
          driverId: 'd',
          online,
        })
        expect(isBalanced(postings)).toBe(true)
        expect(postings.every((p) => Number.isInteger(p.amountPoisha) && p.amountPoisha > 0)).toBe(
          true,
        )
      }
    }
  })

  it('leaves a cash driver owing exactly the commission', () => {
    const postings = tripPaymentPostings({
      farePoisha: 11300,
      commissionBps: 2000,
      driverId: 'd',
      online: false,
    })
    const earned = postings.find((p) => p.account === 'driver_earnings')?.amountPoisha ?? 0
    const held = postings.find((p) => p.account === 'driver_cash_held')?.amountPoisha ?? 0
    expect(earned - held).toBe(-2260)
  })

  it('splits refunds in proportion and always balances', () => {
    for (const refund of [1, 50, 5650, 11299, 11300]) {
      const postings = refundPostings({
        refundPoisha: refund,
        farePoisha: 11300,
        commissionBps: 2000,
        driverId: 'd',
      })
      expect(isBalanced(postings)).toBe(true)
    }
    const full = refundPostings({
      refundPoisha: 11300,
      farePoisha: 11300,
      commissionBps: 2000,
      driverId: 'd',
    })
    expect(full.find((p) => p.account === 'platform_commission')?.amountPoisha).toBe(2260)
    expect(() =>
      refundPostings({
        refundPoisha: 11301,
        farePoisha: 11300,
        commissionBps: 2000,
        driverId: 'd',
      }),
    ).toThrow()
  })
})

describe('SSLCommerz signature', () => {
  const body = {
    tran_id: 'pay-1',
    val_id: 'v1',
    amount: '113.00',
    status: 'VALID',
    currency: 'BDT',
  }

  it('accepts a correctly signed message', () => {
    expect(isValidSslcommerzSignature(signLikeSslcommerz(body, 'store-pass'), 'store-pass')).toBe(
      true,
    )
  })

  it('rejects a changed amount, a wrong password, or no signature', () => {
    const signed = signLikeSslcommerz(body, 'store-pass')
    expect(isValidSslcommerzSignature({ ...signed, amount: '1.00' }, 'store-pass')).toBe(false)
    expect(isValidSslcommerzSignature(signed, 'other-pass')).toBe(false)
    expect(isValidSslcommerzSignature(body, 'store-pass')).toBe(false)
  })
})

describe('promo and credit postings', () => {
  const sum = (postings: Posting[], account: string, direction: 'debit' | 'credit') =>
    postings
      .filter((p) => p.account === account && p.direction === direction)
      .reduce((total, p) => total + p.amountPoisha, 0)

  it('driver earnings and commission come from the full fare, whatever the discount', () => {
    const plain = tripPaymentPostings({
      farePoisha: 20000,
      commissionBps: 2000,
      driverId: 'd',
      online: false,
    })
    const promo = tripPaymentPostings({
      farePoisha: 20000,
      commissionBps: 2000,
      driverId: 'd',
      online: false,
      discountPoisha: 5000,
      creditPoisha: 3000,
      riderId: 'r',
    })
    expect(sum(promo, 'driver_earnings', 'credit')).toBe(sum(plain, 'driver_earnings', 'credit'))
    expect(sum(promo, 'platform_commission', 'credit')).toBe(4000)
    expect(sum(promo, 'driver_cash_held', 'debit')).toBe(12000)
    expect(sum(promo, 'platform_promotions', 'debit')).toBe(5000)
    expect(sum(promo, 'rider_fares', 'debit')).toBe(3000)
    expect(isBalanced(promo)).toBe(true)
  })

  it('a fully covered ride has no cash line and still balances', () => {
    const covered = tripPaymentPostings({
      farePoisha: 9000,
      commissionBps: 2000,
      driverId: 'd',
      online: false,
      discountPoisha: 4000,
      creditPoisha: 5000,
      riderId: 'r',
    })
    expect(covered.some((p) => p.account === 'driver_cash_held')).toBe(false)
    expect(isBalanced(covered)).toBe(true)
  })

  it('refuses discount + credit above the fare', () => {
    expect(() =>
      tripPaymentPostings({
        farePoisha: 100,
        commissionBps: 0,
        driverId: 'd',
        online: true,
        discountPoisha: 80,
        creditPoisha: 30,
        riderId: 'r',
      }),
    ).toThrow(RangeError)
  })

  it('grant and use of credit balance', () => {
    expect(isBalanced(creditGrantPostings('r', 5000))).toBe(true)
    expect(isBalanced(creditUsePostings('r', 5000))).toBe(true)
    expect(() => creditGrantPostings('r', 0)).toThrow(RangeError)
  })
})

describe('driver payouts and deposits', () => {
  it('both balance and refuse zero', () => {
    expect(isBalanced(payoutPostings('d', 50_000))).toBe(true)
    expect(isBalanced(depositPostings('d', 2_000))).toBe(true)
    expect(() => payoutPostings('d', 0)).toThrow(RangeError)
    expect(() => depositPostings('d', -1)).toThrow(RangeError)
    expect(isBalanced(questBonusPostings('d', 20_000))).toBe(true)
    expect(() => questBonusPostings('d', 0)).toThrow(RangeError)
  })
})

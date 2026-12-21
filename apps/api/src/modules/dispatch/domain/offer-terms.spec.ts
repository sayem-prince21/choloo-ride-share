import { describe, expect, it } from 'vitest'
import { driverEarnings, pickupEtaMinutes } from './offer-terms.js'

describe('offer terms', () => {
  it('estimates pickup time at Dhaka speed, never below a minute', () => {
    expect(pickupEtaMinutes(0)).toBe(1)
    expect(pickupEtaMinutes(250)).toBe(1)
    expect(pickupEtaMinutes(251)).toBe(2)
    expect(pickupEtaMinutes(3000)).toBe(12)
  })

  it('shows the driver the fare minus commission, in whole poisha', () => {
    expect(driverEarnings(11300, 2000)).toBe(9040)
    expect(driverEarnings(11303, 2000)).toBe(9042)
    expect(driverEarnings(11300, 0)).toBe(11300)
  })
})

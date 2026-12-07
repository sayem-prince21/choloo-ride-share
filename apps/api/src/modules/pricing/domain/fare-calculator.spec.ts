import { calculateFare, calculateFareBreakdown } from './fare-calculator.js'
import type { FareRule } from './fare-table.js'

const rule: FareRule = { baseFare: 2000, perKm: 1200, perMinute: 100, minimumFare: 4000 }

describe('calculateFare', () => {
  it('adds base fare, distance and time', () => {
    // 2000 + 1200 × 5 km + 100 × 10 min = 9000 poisha = ৳90
    expect(calculateFare(rule, { distanceMeters: 5000, durationSeconds: 600 })).toBe(9000)
  })

  it('never charges less than the minimum fare', () => {
    expect(calculateFare(rule, { distanceMeters: 100, durationSeconds: 30 })).toBe(4000)
  })

  it('rounds up to a whole taka', () => {
    // 2000 + 1200 × 3.333 km = 5999.6 poisha → 6000 (৳60)
    expect(calculateFare(rule, { distanceMeters: 3333, durationSeconds: 0 })).toBe(6000)
  })

  it('applies surge pricing', () => {
    expect(
      calculateFare(rule, { distanceMeters: 5000, durationSeconds: 600, surgeMultiplier: 1.5 }),
    ).toBe(13500)
  })

  it('rejects negative distance and discount surges', () => {
    expect(() => calculateFare(rule, { distanceMeters: -1, durationSeconds: 0 })).toThrow(
      RangeError,
    )
    expect(() =>
      calculateFare(rule, { distanceMeters: 1, durationSeconds: 0, surgeMultiplier: 0.5 }),
    ).toThrow(RangeError)
  })
})

describe('calculateFareBreakdown', () => {
  it('lists every part and the parts add up to the total', () => {
    const fare = calculateFareBreakdown(rule, {
      distanceMeters: 3333,
      durationSeconds: 0,
      surgeMultiplier: 1.5,
    })
    expect(fare.baseFare).toBe(2000)
    expect(fare.distanceFare).toBe(4000)
    expect(fare.surge).toBe(3000)
    const sum =
      fare.baseFare +
      fare.distanceFare +
      fare.timeFare +
      fare.surge +
      fare.minimumFareAdjustment +
      fare.rounding
    expect(sum).toBe(fare.total)
    expect(fare.total % 100).toBe(0)
  })

  it('shows the minimum-fare top-up as its own line', () => {
    const fare = calculateFareBreakdown(rule, { distanceMeters: 100, durationSeconds: 30 })
    expect(fare.total).toBe(4000)
    expect(fare.minimumFareAdjustment).toBeGreaterThan(0)
  })
})

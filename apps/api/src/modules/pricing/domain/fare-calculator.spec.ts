import { calculateFare } from './fare-calculator.js'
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

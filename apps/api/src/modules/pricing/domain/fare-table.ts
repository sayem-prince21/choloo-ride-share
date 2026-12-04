import type { Poisha, VehicleType } from '@choloo/types'

export interface FareRule {
  baseFare: Poisha
  perKm: Poisha
  perMinute: Poisha
  minimumFare: Poisha
}

export type FareTable = Record<VehicleType, FareRule>

/**
 * PLACEHOLDER VALUES — set real prices before launch. They are a business decision,
 * and BRTA's guideline says ride-sharing fares may not exceed the taxicab rate.
 * All amounts are in poisha (৳1 = 100).
 */
export const DEFAULT_FARE_TABLE: FareTable = {
  bike: { baseFare: 2000, perKm: 1200, perMinute: 100, minimumFare: 4000 },
  cng: { baseFare: 3000, perKm: 1800, perMinute: 150, minimumFare: 6000 },
  car: { baseFare: 5000, perKm: 3000, perMinute: 300, minimumFare: 12000 },
}

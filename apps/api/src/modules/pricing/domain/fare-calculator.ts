import type { Poisha } from '@choloo/types'
import type { FareRule } from './fare-table.js'

export interface FareInput {
  distanceMeters: number
  durationSeconds: number
  /** 1 = normal price. 1.5 = 50% more during high demand. */
  surgeMultiplier?: number
}

/**
 * Pure function, no I/O: the same input always gives the same fare.
 * The result is rounded up to a whole taka, so riders never see poisha.
 */
export function calculateFare(rule: FareRule, input: FareInput): Poisha {
  const { distanceMeters, durationSeconds, surgeMultiplier = 1 } = input
  if (distanceMeters < 0 || durationSeconds < 0) {
    throw new RangeError('Distance and duration cannot be negative')
  }
  if (surgeMultiplier < 1) {
    throw new RangeError('Surge multiplier cannot lower the price below normal')
  }

  const raw =
    rule.baseFare + (rule.perKm * distanceMeters) / 1000 + (rule.perMinute * durationSeconds) / 60

  const fare = Math.max(raw * surgeMultiplier, rule.minimumFare)
  return Math.ceil(fare / 100) * 100
}

import type { FareBreakdown, Poisha } from '@choloo/types'
import type { FareRule } from './fare-table.js'

export interface FareInput {
  distanceMeters: number
  durationSeconds: number
  /** 1 = normal price. 1.5 = 50% more during high demand. */
  surgeMultiplier?: number
}

/**
 * Pure function, no I/O: the same input always gives the same fare.
 * Every line is a whole number of poisha and the lines add up to `total`,
 * which is rounded up to a whole taka so riders never see poisha.
 */
export function calculateFareBreakdown(rule: FareRule, input: FareInput): FareBreakdown {
  const { distanceMeters, durationSeconds, surgeMultiplier = 1 } = input
  if (distanceMeters < 0 || durationSeconds < 0) {
    throw new RangeError('Distance and duration cannot be negative')
  }
  if (surgeMultiplier < 1) {
    throw new RangeError('Surge multiplier cannot lower the price below normal')
  }

  const baseFare = Math.round(rule.baseFare)
  const distanceFare = Math.round((rule.perKm * distanceMeters) / 1000)
  const timeFare = Math.round((rule.perMinute * durationSeconds) / 60)
  const normal = baseFare + distanceFare + timeFare
  const surge = Math.round(normal * (surgeMultiplier - 1))

  const subtotal = normal + surge
  const minimumFareAdjustment = Math.max(rule.minimumFare - subtotal, 0)
  const beforeRounding = subtotal + minimumFareAdjustment
  const total = Math.ceil(beforeRounding / 100) * 100

  return {
    baseFare,
    distanceFare,
    timeFare,
    surge,
    minimumFareAdjustment,
    rounding: total - beforeRounding,
    total,
  }
}

export function calculateFare(rule: FareRule, input: FareInput): Poisha {
  return calculateFareBreakdown(rule, input).total
}

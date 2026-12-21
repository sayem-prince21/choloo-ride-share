import type { PromoProblem, VehicleType } from '@choloo/types'

export interface PromoTerms {
  discountType: 'percent' | 'flat'
  percentBps: number | null
  amountPoisha: number
  minFarePoisha: number
  vehicleTypes: VehicleType[]
  startsAt: Date
  endsAt: Date
  maxRedemptions: number | null
  perRiderLimit: number
  firstRideOnly: boolean
  active: boolean
}

export interface PromoContext {
  farePoisha: number
  vehicleType: VehicleType
  now: Date
  /** Rides this rider has finished (any). */
  riderCompletedRides: number
  /** This promo's uses by this rider (booked or finished). */
  riderUses: number
  /** This promo's uses by everyone (booked or finished). */
  totalUses: number
}

/** Why this promo can't be used for this ride, or null if it can. Checks run cheapest first. */
export function promoProblem(promo: PromoTerms, context: PromoContext): PromoProblem | null {
  if (!promo.active) return 'not_found'
  if (context.now < promo.startsAt) return 'not_started'
  if (context.now >= promo.endsAt) return 'expired'
  if (promo.vehicleTypes.length > 0 && !promo.vehicleTypes.includes(context.vehicleType))
    return 'vehicle'
  if (context.farePoisha < promo.minFarePoisha) return 'min_fare'
  if (promo.firstRideOnly && context.riderCompletedRides > 0) return 'first_ride_only'
  if (context.riderUses >= promo.perRiderLimit) return 'already_used'
  if (promo.maxRedemptions !== null && context.totalUses >= promo.maxRedemptions) return 'used_up'
  return null
}

/**
 * Poisha off this fare. Percent promos round down and stop at the cap; flat promos never
 * go above the fare. Whole numbers only.
 */
export function promoDiscount(
  promo: Pick<PromoTerms, 'discountType' | 'percentBps' | 'amountPoisha'>,
  farePoisha: number,
): number {
  const raw =
    promo.discountType === 'percent'
      ? Math.min(Math.floor((farePoisha * (promo.percentBps ?? 0)) / 10_000), promo.amountPoisha)
      : promo.amountPoisha
  return Math.max(0, Math.min(raw, farePoisha))
}

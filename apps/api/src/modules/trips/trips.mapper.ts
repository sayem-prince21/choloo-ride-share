import type { DriverSummary, FareBreakdown, Trip, TripPayment, TripStop } from '@choloo/types'
import type { trips } from '../../infrastructure/database/schema.js'

type TripRow = typeof trips.$inferSelect

export interface TripExtras {
  driver?: DriverSummary | null
  riderRating?: number | null
  payment?: TripPayment | null
  promoCode?: string | null
  stops?: TripStop[]
}

/** Database row → API shape. PostGIS points are {x: longitude, y: latitude}. */
export function toTrip(row: TripRow, extras: TripExtras = {}): Trip {
  return {
    id: row.id,
    riderId: row.riderId,
    driverId: row.driverId,
    vehicleType: row.vehicleType,
    status: row.status,
    pickup: { address: row.pickupAddress, lat: row.pickupPoint.y, lng: row.pickupPoint.x },
    dropoff: { address: row.dropoffAddress, lat: row.dropoffPoint.y, lng: row.dropoffPoint.x },
    quotedFare: row.quotedFarePoisha,
    paymentMethod: row.paymentMethod,
    stops: extras.stops ?? [],
    scheduledRideId: row.scheduledRideId,
    promoCode: extras.promoCode ?? null,
    discountPoisha: row.discountPoisha,
    creditPoisha: row.creditPoisha,
    amountDuePoisha: row.quotedFarePoisha - row.discountPoisha - row.creditPoisha,
    fare: row.fareBreakdown ?? totalOnly(row.quotedFarePoisha),
    driver: extras.driver ?? null,
    riderRating: extras.riderRating ?? null,
    payment: extras.payment ?? null,
    distanceMeters: row.distanceMeters,
    requestedAt: row.requestedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  }
}

/** Trips made before breakdowns were stored only know their total. */
function totalOnly(total: number): FareBreakdown {
  return {
    baseFare: total,
    distanceFare: 0,
    timeFare: 0,
    surge: 0,
    minimumFareAdjustment: 0,
    rounding: 0,
    total,
  }
}

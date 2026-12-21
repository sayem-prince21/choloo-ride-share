import type { Coordinates } from './location.js'
import type { Trip } from './trip.js'

/** Events the server pushes over the socket. Names are shared by API and apps. */
export const REALTIME_EVENTS = {
  /** A trip the user takes part in changed (payload: Trip). */
  tripUpdated: 'trip:updated',
  /** A new trip is open for a nearby driver (payload: TripOffer). */
  tripOffered: 'trip:offered',
  /** A trip is no longer open, e.g. another driver took it (payload: { tripId }). */
  offerWithdrawn: 'trip:offer-withdrawn',
  /** The driver's live position during a trip (payload: DriverPosition). */
  driverPosition: 'trip:driver-position',
  /** The driver's verification status changed (payload: { status, reason }). */
  kycUpdated: 'driver:kyc-updated',
} as const

export interface TripOffer {
  trip: Trip
  /** Straight-line distance from the driver to the pickup point. */
  distanceToPickupMeters: number
}

export interface DriverPosition {
  tripId: string
  position: Coordinates
  at: string
}

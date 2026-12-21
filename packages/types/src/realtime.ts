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
  /** The driver missed several offers in a row and was taken offline (payload: { reason }). */
  forcedOffline: 'driver:forced-offline',
  /** To the rider only, when a driver accepts: the 4-digit pickup PIN (payload: { tripId, pin }). */
  pickupPin: 'trip:pickup-pin',
  /** A chat message in a trip the user takes part in (payload: TripMessage). */
  tripMessage: 'trip:message',
  /** The other person read your messages (payload: MessagesRead). */
  messagesRead: 'trip:messages-read',
  /** Support answered or changed one of your tickets (payload: { ticketId }). */
  ticketUpdated: 'ticket:updated',
} as const

export interface TripOffer {
  trip: Trip
  /** Straight-line distance from the driver to the pickup point. */
  distanceToPickupMeters: number
  /** Rough minutes to reach the pickup in Dhaka traffic. */
  pickupEtaMinutes: number
  /** What the driver keeps after the platform commission, in poisha. */
  driverEarningsPoisha: number
  /** The offer disappears after this moment (server time, ISO). */
  expiresAt: string
  /** Seconds left when this was sent; the app counts down from this, not its own clock. */
  secondsLeft: number
}

/** GET /drivers/me/stats: the last 30 days. */
export interface DriverStats {
  offers: number
  accepted: number
  rejected: number
  expired: number
  /** 0–1, accepted ÷ offers. Null with no offers yet. */
  acceptanceRate: number | null
  /** 0–1, trips the driver cancelled ÷ trips accepted. Null with none accepted. */
  cancellationRate: number | null
}

export interface DriverPosition {
  tripId: string
  position: Coordinates
  at: string
}

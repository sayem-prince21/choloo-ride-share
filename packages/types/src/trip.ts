import { z } from 'zod'
import type { PaymentMethod, PaymentStatus } from './payment.js'
import { PAYMENT_METHODS } from './payment.js'
import { PlaceSchema } from './location.js'
import type { Place } from './location.js'
import type { Poisha } from './money.js'
import { VehicleTypeSchema } from './user.js'
import { PromoCodeSchema } from './wallet.js'
import type { VehicleType } from './user.js'

/**
 * Every state a trip can be in. The allowed moves between them live in
 * apps/api/src/modules/trips/domain/trip-state-machine.ts.
 */
export const TRIP_STATUSES = [
  'requested',
  'accepted',
  'driver_arrived',
  'in_progress',
  'completed',
  'cancelled',
] as const
export type TripStatus = (typeof TRIP_STATUSES)[number]

/** Stops between pickup and drop-off ("pick up a friend in Kalabagan on the way"). */
export const MAX_STOPS = 3

export const RequestTripSchema = z.object({
  pickup: PlaceSchema,
  /** In visiting order. The fare covers the whole route. */
  stops: z.array(PlaceSchema).max(MAX_STOPS).default([]),
  dropoff: PlaceSchema,
  vehicleType: VehicleTypeSchema,
  /** How the rider will pay. Cash if not given (older app versions). */
  paymentMethod: z.enum(PAYMENT_METHODS).default('cash'),
  promoCode: PromoCodeSchema.optional(),
  /** Use the rider's credit for this ride (applied when the ride ends). */
  useCredit: z.boolean().default(true),
})
export type RequestTripInput = z.infer<typeof RequestTripSchema>

/** Query string of GET /admin/trips. */
export const ListTripsQuerySchema = z.object({
  status: z.enum(TRIP_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
export type ListTripsQuery = z.infer<typeof ListTripsQuerySchema>

/** What the driver looks like to a rider, once a driver has accepted. */
export interface DriverSummary {
  id: string
  name: string | null
  photoUrl: string | null
  vehicleType: VehicleType
  vehicleModel: string | null
  vehicleColor: string | null
  plateNumber: string
  /** Average of rider ratings, 1–5. Null until the driver has been rated. */
  rating: number | null
  ratingCount: number
}

/**
 * Where the fare comes from. Every line is in poisha and the lines add up to `total`
 * exactly, so the app can print them without doing any maths.
 */
export interface FareBreakdown {
  baseFare: Poisha
  distanceFare: Poisha
  timeFare: Poisha
  /** Extra charged for high demand. 0 when there is no surge. */
  surge: Poisha
  /** Top-up when the trip was cheaper than the minimum fare. */
  minimumFareAdjustment: Poisha
  /** Rounds the total up to a whole taka. */
  rounding: Poisha
  total: Poisha
}

export interface TripPayment {
  id: string
  method: PaymentMethod
  status: PaymentStatus
  amountPoisha: number
  refundedPoisha: number
}

export interface TripStop extends Place {
  position: number
  arrivedAt: string | null
}

export interface Trip {
  id: string
  riderId: string
  driverId: string | null
  vehicleType: VehicleType
  status: TripStatus
  pickup: Place
  dropoff: Place
  /** Fare quoted to the rider before the trip, in poisha. */
  quotedFare: Poisha
  fare: FareBreakdown
  /** How the rider pays. */
  paymentMethod: PaymentMethod
  /** Stops between pickup and drop-off, in order; `arrivedAt` once the driver got there. */
  stops: TripStop[]
  /** Set when this ride was booked ahead of time. */
  scheduledRideId: string | null
  /** Promo used for this ride, and what it took off (paid by Choloo, not the driver). */
  promoCode: string | null
  discountPoisha: Poisha
  /** Rider credit used; set when the ride ends. */
  creditPoisha: Poisha
  /** What the rider still pays by `paymentMethod`: fare − discount − credit. */
  amountDuePoisha: Poisha
  /** The trip's payment, once one exists (cash is recorded when the trip completes). */
  payment: TripPayment | null
  /** Null until a driver accepts. */
  driver: DriverSummary | null
  /** The score (1–5) the rider gave the driver, if any. */
  riderRating: number | null
  distanceMeters: number
  requestedAt: string
  completedAt: string | null
}

export const RateTripSchema = z.object({
  score: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
})
export type RateTripInput = z.infer<typeof RateTripSchema>

/** Query string of GET /trips/me. */
export const MyTripsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  /** `requestedAt` of the last trip of the previous page. */
  before: z.string().datetime().optional(),
})
export type MyTripsQuery = z.infer<typeof MyTripsQuerySchema>

/** Body of POST /trips/:id/start: the PIN the rider tells the driver. */
export const StartTripSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, 'The PIN has 4 digits'),
})
export type StartTripInput = z.infer<typeof StartTripSchema>

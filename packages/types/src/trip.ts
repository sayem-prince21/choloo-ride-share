import { z } from 'zod'
import type { PaymentMethod } from './payment.js'
import { PlaceSchema } from './location.js'
import type { Place } from './location.js'
import type { Poisha } from './money.js'
import { VehicleTypeSchema } from './user.js'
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

export const RequestTripSchema = z.object({
  pickup: PlaceSchema,
  dropoff: PlaceSchema,
  vehicleType: VehicleTypeSchema,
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
  /** How the rider pays. Only cash until the payments module lands. */
  paymentMethod: PaymentMethod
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

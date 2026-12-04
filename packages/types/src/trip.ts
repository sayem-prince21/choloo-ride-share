import { z } from 'zod'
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
  distanceMeters: number
  requestedAt: string
  completedAt: string | null
}

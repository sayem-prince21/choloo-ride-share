import { z } from 'zod'
import type { Place } from './location.js'
import type { PaymentMethod } from './payment.js'
import { RequestTripSchema } from './trip.js'
import type { VehicleType } from './user.js'

/** Book at least this far ahead… */
export const SCHEDULE_MIN_LEAD_MINUTES = 20
/** …and at most this far. */
export const SCHEDULE_MAX_DAYS = 7
/** Drivers are looked for this long before the pickup time. */
export const SCHEDULE_DISPATCH_LEAD_MINUTES = 10
/** Upcoming booked rides one rider can have. */
export const MAX_UPCOMING_SCHEDULED = 3

/** POST /scheduled-rides: a normal booking plus when. */
export const ScheduleRideSchema = RequestTripSchema.extend({
  /** Pickup time, ISO with offset (e.g. 2026-12-24T08:30:00+06:00). */
  scheduledFor: z.iso.datetime({ offset: true }),
})
export type ScheduleRideInput = z.infer<typeof ScheduleRideSchema>

export const SCHEDULED_RIDE_STATUSES = ['scheduled', 'dispatched', 'cancelled', 'failed'] as const
export type ScheduledRideStatus = (typeof SCHEDULED_RIDE_STATUSES)[number]

export interface ScheduledRide {
  id: string
  status: ScheduledRideStatus
  scheduledFor: string
  pickup: Place
  stops: Place[]
  dropoff: Place
  vehicleType: VehicleType
  paymentMethod: PaymentMethod
  promoCode: string | null
  /** The fare when booked; the final fare is set when drivers are looked for. */
  estimatedFarePoisha: number
  /** The live trip, once dispatched. */
  tripId: string | null
  /** Why it could not be dispatched (e.g. "another ride in progress"). */
  failureReason: string | null
  createdAt: string
}

import { z } from 'zod'

/**
 * Why a driver's location looked fake.
 * - mock_location: the phone says a "fake GPS" app supplied it (Android).
 * - impossible_speed: it jumped farther than a vehicle can go in that time.
 * - outside_service_area: outside Bangladesh.
 * - arrived_far: "arrived at pickup" tapped while far from the pickup.
 * - no_movement: a ride completed while the phone barely moved.
 * The first three reject the location and count as strikes; the last two are for review only.
 */
export const GPS_FLAG_KINDS = [
  'mock_location',
  'impossible_speed',
  'outside_service_area',
  'arrived_far',
  'no_movement',
] as const
export type GpsFlagKind = (typeof GPS_FLAG_KINDS)[number]

/** One suspicious location event, as GET /admin/gps-flags returns it. */
export interface GpsFlag {
  id: string
  driver: { id: string; name: string | null; phone: string }
  kind: GpsFlagKind
  tripId: string | null
  details: Record<string, number | string | boolean>
  createdAt: string
}

/** A driver kept offline for fake GPS until an admin looks (GET /admin/gps-holds). */
export interface GpsHold {
  driver: { id: string; name: string | null; phone: string }
  since: string
  /** Flags in the last 7 days, by kind. */
  flags: Partial<Record<GpsFlagKind, number>>
}

export const ReleaseGpsHoldSchema = z.object({
  /** What the admin checked, e.g. "Called the driver, phone had a GPS app for games". */
  note: z.string().trim().min(5).max(500),
})
export type ReleaseGpsHoldInput = z.infer<typeof ReleaseGpsHoldSchema>

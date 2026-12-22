import { z } from 'zod'

/** A point on the map. Latitude first, as people say it. */
export const CoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})
export type Coordinates = z.infer<typeof CoordinatesSchema>

/** A named place the rider picked, e.g. "Dhanmondi 27". */
export const PlaceSchema = CoordinatesSchema.extend({
  address: z.string().min(1).max(200),
})
export type Place = z.infer<typeof PlaceSchema>

/** What the driver app sends every few seconds while online. */
export const DriverLocationUpdateSchema = CoordinatesSchema.extend({
  /** Direction of travel in degrees (0 = north), if the phone knows it. */
  heading: z.number().min(0).max(360).optional(),
  /** Speed in metres per second, if the phone knows it. */
  speed: z.number().min(0).optional(),
  /** Android marks positions that come from a "mock location" (fake GPS) app. */
  mocked: z.boolean().optional(),
})
export type DriverLocationUpdate = z.infer<typeof DriverLocationUpdateSchema>

export const SAVED_PLACE_LABELS = ['home', 'work', 'other'] as const
export type SavedPlaceLabel = (typeof SAVED_PLACE_LABELS)[number]

export const SavedPlaceInputSchema = z.object({
  label: z.enum(SAVED_PLACE_LABELS),
  /** Shown for "other" places, e.g. "Mom's house". */
  name: z.string().trim().min(1).max(60).optional(),
  place: PlaceSchema,
})
export type SavedPlaceInput = z.infer<typeof SavedPlaceInputSchema>

export interface SavedPlace {
  id: string
  label: SavedPlaceLabel
  name: string | null
  place: Place
}

/** Query string of GET /places/search. */
export const PlaceSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  /** Bias results towards where the rider is. */
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
})
export type PlaceSearchQuery = z.infer<typeof PlaceSearchQuerySchema>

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
})
export type DriverLocationUpdate = z.infer<typeof DriverLocationUpdateSchema>

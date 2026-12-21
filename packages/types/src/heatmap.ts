import { z } from 'zod'

export const HeatmapQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
})
export type HeatmapQuery = z.infer<typeof HeatmapQuerySchema>

/** One ~500 m square of the city. Never exact pickup points, and never cells with a single ride. */
export interface HeatCell {
  /** Centre of the cell. */
  lat: number
  lng: number
  /** Ride requests here in the last `windowMinutes`. */
  requests: number
  /** Free drivers online near the centre right now. */
  drivers: number
  /** 1 = some demand, 2 = busy, 3 = many more riders than drivers. */
  level: 1 | 2 | 3
  /** From the driver asking (driver view only). */
  distanceMeters?: number
}

export interface Heatmap {
  generatedAt: string
  windowMinutes: number
  cellMeters: number
  cells: HeatCell[]
}

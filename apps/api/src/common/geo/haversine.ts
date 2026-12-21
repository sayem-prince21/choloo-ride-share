import type { Coordinates } from '@choloo/types'

const EARTH_RADIUS_METERS = 6_371_000

/**
 * Straight-line ("as the crow flies") distance between two points, in metres.
 * Road distance is always longer: use a routing API for fares once it is wired in.
 */
export function haversineMeters(from: Coordinates, to: Coordinates): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = toRadians(to.lat - from.lat)
  const dLng = toRadians(to.lng - from.lng)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(a))
}

/** Straight-line length of a route through `points` in order (pickup, stops…, drop-off). */
export function routeMeters(points: readonly Coordinates[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += haversineMeters(points[i - 1]!, points[i]!)
  return total
}

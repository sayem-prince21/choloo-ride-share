import type { Trip } from '@choloo/types'
import type { trips } from '../../infrastructure/database/schema.js'

type TripRow = typeof trips.$inferSelect

/** Database row → API shape. PostGIS points are {x: longitude, y: latitude}. */
export function toTrip(row: TripRow): Trip {
  return {
    id: row.id,
    riderId: row.riderId,
    driverId: row.driverId,
    vehicleType: row.vehicleType,
    status: row.status,
    pickup: { address: row.pickupAddress, lat: row.pickupPoint.y, lng: row.pickupPoint.x },
    dropoff: { address: row.dropoffAddress, lat: row.dropoffPoint.y, lng: row.dropoffPoint.x },
    quotedFare: row.quotedFarePoisha,
    distanceMeters: row.distanceMeters,
    requestedAt: row.requestedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  }
}

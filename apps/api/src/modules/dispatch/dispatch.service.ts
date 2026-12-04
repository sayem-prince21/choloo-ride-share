import { Injectable } from '@nestjs/common'
import type { Coordinates, VehicleType } from '@choloo/types'
import { LocationService } from '../location/location.service.js'
import { selectCandidates } from './domain/select-candidates.js'
import type { Candidate } from './domain/select-candidates.js'

const SEARCH_RADIUS_METERS = 3000
const MAX_CANDIDATES = 5

/**
 * Finds drivers for a new trip.
 *
 * Next step: offer the trip to the first candidate, wait 15 seconds with a BullMQ
 * delayed job, then move to the next candidate if nobody accepted.
 */
@Injectable()
export class DispatchService {
  constructor(private readonly location: LocationService) {}

  async findCandidates(
    pickup: Coordinates,
    vehicleType: VehicleType,
    excludedDriverIds: ReadonlySet<string> = new Set(),
  ): Promise<Candidate[]> {
    const nearby = await this.location.findNearbyDrivers(
      pickup,
      vehicleType,
      SEARCH_RADIUS_METERS,
      MAX_CANDIDATES + excludedDriverIds.size,
    )
    return selectCandidates(nearby, { excludedDriverIds, maxCandidates: MAX_CANDIDATES })
  }
}

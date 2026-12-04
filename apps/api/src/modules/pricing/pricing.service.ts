import { Injectable } from '@nestjs/common'
import type { Poisha, VehicleType } from '@choloo/types'
import { calculateFare } from './domain/fare-calculator.js'
import { DEFAULT_FARE_TABLE } from './domain/fare-table.js'
import type { FareTable } from './domain/fare-table.js'

/**
 * PLACEHOLDER: an assumed average city speed (15 km/h), used only to estimate trip
 * time until a routing API (Google Maps, Barikoi) returns real durations.
 */
const ASSUMED_SPEED_METERS_PER_SECOND = 15_000 / 3600

@Injectable()
export class PricingService {
  private readonly fareTable: FareTable = DEFAULT_FARE_TABLE

  quote(vehicleType: VehicleType, distanceMeters: number): Poisha {
    return calculateFare(this.fareTable[vehicleType], {
      distanceMeters,
      durationSeconds: distanceMeters / ASSUMED_SPEED_METERS_PER_SECOND,
    })
  }
}

import type { Place } from '@choloo/types'

export interface PlaceSearchOptions {
  /** Bias results towards this point (the rider's location). */
  near?: { lat: number; lng: number }
}

/** The port every geocoding provider implements (Google today; Barikoi is a candidate). */
export interface PlacesProvider {
  search(query: string, options: PlaceSearchOptions): Promise<Place[]>
}

export const PLACES_PROVIDER = Symbol('PLACES_PROVIDER')

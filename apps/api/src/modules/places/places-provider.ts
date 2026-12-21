import type { Place } from '@choloo/types'

export interface PlaceSearchOptions {
  /** Bias results towards this point (the rider's location). */
  near?: { lat: number; lng: number }
}

/**
 * The port every geocoding provider implements. `search` throws PlacesProviderError when the
 * provider is down or refuses us, and returns [] when it simply found nothing, so failover
 * only moves on for outages.
 */
export interface PlacesProvider {
  readonly name: string
  search(query: string, options: PlaceSearchOptions): Promise<Place[]>
}

export class PlacesProviderError extends Error {}

/** Providers in the order they are tried (see PlacesModule). */
export const PLACES_PROVIDERS = Symbol('PLACES_PROVIDERS')

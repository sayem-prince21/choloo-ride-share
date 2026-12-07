import { Injectable, Logger } from '@nestjs/common'
import type { Place } from '@choloo/types'
import type { PlaceSearchOptions, PlacesProvider } from './places-provider.js'

const SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText'
/** Roughly Dhaka and its surroundings: results outside are not useful for a Dhaka launch. */
const DHAKA_BOUNDS = {
  low: { latitude: 23.65, longitude: 90.3 },
  high: { latitude: 23.95, longitude: 90.55 },
}

interface GooglePlace {
  displayName?: { text?: string }
  formattedAddress?: string
  location?: { latitude: number; longitude: number }
}

/** Places API (New) "Text Search". Only the fields we show are requested, which keeps it cheap. */
@Injectable()
export class GooglePlacesProvider implements PlacesProvider {
  private readonly logger = new Logger('Places')

  constructor(private readonly apiKey: string) {}

  async search(query: string, options: PlaceSearchOptions): Promise<Place[]> {
    try {
      const response = await fetch(SEARCH_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': this.apiKey,
          'x-goog-fieldmask': 'places.displayName,places.formattedAddress,places.location',
        },
        body: JSON.stringify({
          textQuery: query,
          languageCode: 'bn',
          regionCode: 'BD',
          pageSize: 8,
          locationBias: options.near
            ? {
                circle: {
                  center: { latitude: options.near.lat, longitude: options.near.lng },
                  radius: 20_000,
                },
              }
            : { rectangle: DHAKA_BOUNDS },
        }),
        signal: AbortSignal.timeout(8_000),
      })
      if (!response.ok) {
        this.logger.warn(`Places search answered ${response.status}`)
        return []
      }
      const { places = [] } = (await response.json()) as { places?: GooglePlace[] }
      return places.flatMap((place) => {
        if (!place.location) return []
        const name = place.displayName?.text
        const address = [name, place.formattedAddress].filter(Boolean).join(', ')
        return address
          ? [
              {
                address: address.slice(0, 200),
                lat: place.location.latitude,
                lng: place.location.longitude,
              },
            ]
          : []
      })
    } catch (error) {
      this.logger.warn(`Places search failed: ${error instanceof Error ? error.message : error}`)
      return []
    }
  }
}

import type { Place } from '@choloo/types'
import type { PlaceSearchOptions, PlacesProvider } from './places-provider.js'
import { PlacesProviderError } from './places-provider.js'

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
export class GooglePlacesProvider implements PlacesProvider {
  readonly name = 'google'

  constructor(
    private readonly apiKey: string,
    private readonly searchUrl: string,
  ) {}

  async search(query: string, options: PlaceSearchOptions): Promise<Place[]> {
    let response: Response
    try {
      response = await fetch(this.searchUrl, {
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
        // A rider is typing: better a quick answer from the next provider than a long wait.
        signal: AbortSignal.timeout(5_000),
      })
    } catch (error) {
      throw new PlacesProviderError(
        `Google Places unreachable: ${error instanceof Error ? error.message : error}`,
      )
    }
    if (!response.ok) throw new PlacesProviderError(`Google Places answered ${response.status}`)
    {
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
    }
  }
}

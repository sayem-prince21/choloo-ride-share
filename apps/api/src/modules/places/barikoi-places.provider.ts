import type { Place } from '@choloo/types'
import type { PlaceSearchOptions, PlacesProvider } from './places-provider.js'
import { PlacesProviderError } from './places-provider.js'

/** Dhaka as minlon,minlat,maxlon,maxlat, Barikoi's bbox order. */
const DHAKA_BBOX = '90.3,23.65,90.55,23.95'

interface BarikoiPlace {
  address?: string
  address_bn?: string
  area?: string
  city?: string
  latitude?: string | number
  longitude?: string | number
}

/**
 * Barikoi autocomplete (v2): a Bangladeshi map provider with strong local address data.
 * GET {base}/v2/api/search/autocomplete/place?api_key&q, docs: https://docs.barikoi.com/api
 */
export class BarikoiPlacesProvider implements PlacesProvider {
  readonly name = 'barikoi'

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
  ) {}

  async search(query: string, options: PlaceSearchOptions): Promise<Place[]> {
    const url = new URL('/v2/api/search/autocomplete/place', this.baseUrl)
    url.searchParams.set('api_key', this.apiKey)
    url.searchParams.set('q', query)
    url.searchParams.set('bangla', 'true')
    if (options.near) {
      // Sent together, they sort results by distance from the rider.
      url.searchParams.set('latitude', String(options.near.lat))
      url.searchParams.set('longitude', String(options.near.lng))
    } else {
      url.searchParams.set('bbox', DHAKA_BBOX)
    }

    let response: Response
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(5_000) })
    } catch (error) {
      throw new PlacesProviderError(
        `Barikoi unreachable: ${error instanceof Error ? error.message : error}`,
      )
    }
    // 401 bad key, 402 billing, 429 over the limit, 5xx: all mean "use someone else".
    if (!response.ok) throw new PlacesProviderError(`Barikoi answered ${response.status}`)
    // Nothing found is {"message":"Address not found","status":200}: a normal empty answer.
    const { places = [] } = (await response.json()) as { places?: BarikoiPlace[] }
    return places
      .flatMap((place) => {
        const lat = Number(place.latitude)
        const lng = Number(place.longitude)
        const address = (place.address_bn || place.address)?.trim()
        if (!address || !Number.isFinite(lat) || !Number.isFinite(lng)) return []
        return [{ address: address.slice(0, 200), lat, lng }]
      })
      .slice(0, 8)
  }
}

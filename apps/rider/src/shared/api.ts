import {
  createAuthApi,
  createHttpClient,
  createRealtimeClient,
  createTripApi,
} from '@choloo/mobile-core'
import type { Place, SavedPlace, SavedPlaceInput } from '@choloo/types'
import { useSession } from './session'

const baseUrl = process.env.EXPO_PUBLIC_API_URL
if (!baseUrl) throw new Error('EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env.')

export const http = createHttpClient({
  baseUrl,
  getToken: () => useSession.getState().session?.accessToken,
  refresh: () => useSession.getState().refresh(),
  onUnauthorized: () => void useSession.getState().signOut(),
})

export const authApi = createAuthApi(http)
export const tripApi = createTripApi(http)
export const realtime = createRealtimeClient(baseUrl, () => void useSession.getState().refresh())

export const placesApi = {
  search: (q: string, near?: { lat: number; lng: number }) => {
    const params = new URLSearchParams({ q })
    if (near) {
      params.set('lat', String(near.lat))
      params.set('lng', String(near.lng))
    }
    return http<Place[]>(`/places/search?${params}`)
  },
  listSaved: () => http<SavedPlace[]>('/places/saved'),
  save: (input: SavedPlaceInput) =>
    http<SavedPlace>('/places/saved', { method: 'POST', body: JSON.stringify(input) }),
  remove: (id: string) => http<void>(`/places/saved/${id}`, { method: 'DELETE' }),
}

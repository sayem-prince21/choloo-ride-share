import type {
  AuthSession,
  Coordinates,
  Place,
  RateTripInput,
  RequestOtpInput,
  RequestTripInput,
  SavedPlace,
  SavedPlaceInput,
  Trip,
  VerifyOtpInput,
} from '@choloo/types'
import { http } from '../../shared/api/http'

export function requestRiderOtp(input: RequestOtpInput): Promise<void> {
  return http('/auth/otp/request', { method: 'POST', body: JSON.stringify(input) })
}

export function verifyRiderOtp(input: VerifyOtpInput): Promise<AuthSession> {
  return http('/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ ...input, role: 'rider' }),
  })
}

export const placesApi = {
  search: (query: string, near?: Coordinates): Promise<Place[]> => {
    const params = new URLSearchParams({ q: query })
    if (near) {
      params.set('lat', String(near.lat))
      params.set('lng', String(near.lng))
    }
    return http(`/places/search?${params}`)
  },
  listSaved: (): Promise<SavedPlace[]> => http('/places/saved'),
  save: (input: SavedPlaceInput): Promise<SavedPlace> =>
    http('/places/saved', { method: 'POST', body: JSON.stringify(input) }),
  remove: (id: string): Promise<void> => http(`/places/saved/${id}`, { method: 'DELETE' }),
}

export const riderTripApi = {
  request: (input: RequestTripInput): Promise<Trip> =>
    http('/trips', { method: 'POST', body: JSON.stringify(input) }),
  active: (): Promise<Trip | null> => http('/trips/active'),
  get: (id: string): Promise<Trip> => http(`/trips/${id}`),
  mine: (): Promise<Trip[]> => http('/trips/me'),
  cancel: (id: string): Promise<Trip> => http(`/trips/${id}/cancel`, { method: 'POST' }),
  advance: (id: string): Promise<Trip> => http(`/trips/${id}/advance`, { method: 'POST' }),
  rate: (id: string, input: RateTripInput): Promise<Trip> =>
    http(`/trips/${id}/rate`, { method: 'POST', body: JSON.stringify(input) }),
}

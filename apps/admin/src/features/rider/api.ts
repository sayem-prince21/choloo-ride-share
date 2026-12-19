import type {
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
import type {
  AuthModalMode,
  PaymentPreference,
  RiderAuthSession,
  RiderProfile,
} from './session'

export interface OtpRequestResponse {
  exists: boolean
}

export interface VerifyRiderOtpInput extends VerifyOtpInput {
  mode?: AuthModalMode
  name?: string
  email?: string
}

export interface UpdateRiderProfileInput {
  name?: string
  email?: string | null
  emergencyContact?: string | null
  preferredPayment?: PaymentPreference
}

export function requestRiderOtp(input: RequestOtpInput): Promise<OtpRequestResponse> {
  return http('/auth/otp/request', { method: 'POST', body: JSON.stringify(input) })
}

export function verifyRiderOtp(input: VerifyRiderOtpInput): Promise<RiderAuthSession> {
  return http('/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ ...input, role: 'rider' }),
  })
}

export function getRiderMe(): Promise<{ user: RiderProfile }> {
  return http('/auth/me')
}

export function logoutRider(): Promise<void> {
  return http('/auth/logout', { method: 'POST' })
}

export function getRiderProfile(): Promise<RiderProfile> {
  return http('/profile')
}

export function updateRiderProfile(input: UpdateRiderProfileInput): Promise<RiderProfile> {
  return http('/profile', { method: 'PATCH', body: JSON.stringify(input) })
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

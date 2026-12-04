import type { RequestTripInput, Trip } from '@choloo/types'
import { http } from '../../shared/api'

export const tripApi = {
  request: (input: RequestTripInput) =>
    http<Trip>('/trips', { method: 'POST', body: JSON.stringify(input) }),
  get: (tripId: string) => http<Trip>(`/trips/${tripId}`),
  cancel: (tripId: string) => http<Trip>(`/trips/${tripId}/cancel`, { method: 'POST' }),
}

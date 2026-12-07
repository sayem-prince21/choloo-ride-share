import type { MyTripsQuery, RateTripInput, RequestTripInput, Trip, TripOffer } from '@choloo/types'
import type { Http } from '../api/http'

/** Every trip endpoint the apps use. Rider-only and driver-only calls share one object. */
export function createTripApi(http: Http) {
  const post = <T>(path: string, body?: unknown) =>
    http<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined })

  return {
    request: (input: RequestTripInput) => post<Trip>('/trips', input),
    get: (id: string) => http<Trip>(`/trips/${id}`),
    active: () => http<Trip | null>('/trips/active'),
    mine: (query: Partial<MyTripsQuery> = {}) => {
      const params = new URLSearchParams()
      if (query.limit) params.set('limit', String(query.limit))
      if (query.before) params.set('before', query.before)
      return http<Trip[]>(`/trips/me?${params}`)
    },
    cancel: (id: string) => post<Trip>(`/trips/${id}/cancel`),
    rate: (id: string, input: RateTripInput) => post<Trip>(`/trips/${id}/rating`, input),
    // Driver side
    offers: () => http<TripOffer[]>('/trips/offers'),
    accept: (id: string) => post<Trip>(`/trips/${id}/accept`),
    arrived: (id: string) => post<Trip>(`/trips/${id}/arrived`),
    start: (id: string) => post<Trip>(`/trips/${id}/start`),
    complete: (id: string) => post<Trip>(`/trips/${id}/complete`),
  }
}
export type TripApi = ReturnType<typeof createTripApi>

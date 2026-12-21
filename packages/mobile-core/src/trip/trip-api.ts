import type { MyTripsQuery, RateTripInput, RequestTripInput, Trip, TripOffer } from '@choloo/types'
import type { Http } from '../api/http'

/** Every trip endpoint the apps use. Rider-only and driver-only calls share one object. */
export function createTripApi(http: Http) {
  const post = <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
    http<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
      ...(headers && { headers }),
    })

  return {
    /**
     * Pass the same `idempotencyKey` when retrying one booking (after a timeout on a
     * weak network): the server then returns the first trip instead of making a second.
     */
    request: (input: RequestTripInput, idempotencyKey: string) =>
      post<Trip>('/trips', input, { 'Idempotency-Key': idempotencyKey }),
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

/** A random key for one user action (one booking). Not a secret, only unique. */
export function newIdempotencyKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

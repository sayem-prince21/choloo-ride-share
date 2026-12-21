import type { ListTripsQuery, Trip } from '@choloo/types'
import { http } from '../../shared/api/http'

export function listTrips(query: Partial<ListTripsQuery>): Promise<Trip[]> {
  const params = new URLSearchParams()
  if (query.status) params.set('status', query.status)
  if (query.limit) params.set('limit', String(query.limit))
  return http(`/admin/trips?${params}`)
}

export function cancelTrip(id: string, reason: string): Promise<Trip> {
  return http(`/admin/trips/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) })
}

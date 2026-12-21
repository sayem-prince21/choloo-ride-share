import type { ListTripsQuery, Trip, TripMessage } from '@choloo/types'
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

export function refundPayment(
  paymentId: string,
  input: { amountPoisha: number; reason: string },
): Promise<void> {
  return http(`/admin/payments/${paymentId}/refund`, {
    method: 'POST',
    body: JSON.stringify(input),
    // One key per click: a retried click can't refund twice.
    headers: { 'Idempotency-Key': `refund-${paymentId}-${Date.now().toString(36)}` },
  })
}

/** Reading a trip's chat is recorded in the audit log, so only fetch it on request. */
export function tripMessages(id: string): Promise<TripMessage[]> {
  return http(`/admin/trips/${id}/messages`)
}

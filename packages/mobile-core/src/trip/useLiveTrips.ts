import type { Trip } from '@choloo/types'
import { REALTIME_EVENTS } from '@choloo/types'
import { useQueryClient } from '@tanstack/react-query'
import type { RealtimeClient } from '../realtime/client'
import { useRealtimeEvent } from '../realtime/useRealtimeEvent'

export const ACTIVE_TRIP_KEY = ['trip', 'active'] as const
export const tripKey = (id: string) => ['trip', id] as const

/**
 * Keeps the trip screens fresh: whenever the server says a trip changed,
 * write it into the query cache so every screen showing it re-renders.
 */
export function useLiveTrips(client: RealtimeClient): void {
  const queryClient = useQueryClient()
  useRealtimeEvent<Trip>(client, REALTIME_EVENTS.tripUpdated, (trip) => {
    queryClient.setQueryData(tripKey(trip.id), trip)
    const finished = trip.status === 'completed' || trip.status === 'cancelled'
    // Keep a finished trip visible (so the rider can rate it) until the user dismisses it.
    queryClient.setQueryData(ACTIVE_TRIP_KEY, trip)
    if (finished) void queryClient.invalidateQueries({ queryKey: ['history'] })
  })
}

import type { TripOffer } from '@choloo/types'
import { useEffect, useState } from 'react'

/**
 * When each offer runs out, on this phone's clock. Taken from the server's `secondsLeft`
 * the first time the app sees the offer, so a phone clock that is minutes off (common)
 * doesn't break the countdown, and a refetch doesn't restart it.
 */
const deadlines = new Map<string, number>()

export function offerDeadline(offer: TripOffer): number {
  let deadline = deadlines.get(offer.trip.id)
  if (deadline === undefined) {
    deadline = Date.now() + offer.secondsLeft * 1000
    deadlines.set(offer.trip.id, deadline)
  }
  return deadline
}

/** Forget offers that are gone, so the map doesn't grow during a long shift. */
export function forgetOffersExcept(tripIds: string[]): void {
  for (const id of deadlines.keys()) if (!tripIds.includes(id)) deadlines.delete(id)
}

/** Re-renders a few times a second while `active`; returns the current time. */
export function useTicker(active: boolean, everyMs = 250): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(timer)
  }, [active, everyMs])
  return now
}

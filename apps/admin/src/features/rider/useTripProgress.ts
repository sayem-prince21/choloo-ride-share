import { useCallback, useEffect, useRef, useState } from 'react'
import type { TripStatus } from '@choloo/types'

const APPROACH_DURATION_MS = 11_000
const IN_TRIP_DURATION_MS = 46_000
const TICK_MS = 90

export interface TripProgressState {
  /** Progress ratio 0..1 within the active phase (accepted approach OR in_progress trip). */
  progress: number
  /** True when the rider explicitly switched to live device GPS tracking. */
  useLiveGps: boolean
  /** Latest real device GPS coordinates when useLiveGps is active. */
  gpsCoords: [number, number] | null
  /** Localized error key if GPS permission/signal failed. */
  gpsErrorKey: string | null
  toggleLiveGps: () => void
}

/**
 * Tracks smooth forward progress along the real road route for an active trip.
 * Never loops backward like a demo spinner: accepted moves smoothly 0->0.96,
 * in_progress drives continuously 0->1, and completed holds cleanly at 1.
 */
export function useTripProgress(
  tripId: string | undefined,
  status: TripStatus | undefined,
): TripProgressState {
  const [phaseTick, setPhaseTick] = useState<{ key: string; value: number }>({
    key: '',
    value: 0,
  })
  const [useLiveGps, setUseLiveGps] = useState(false)
  const [gpsCoords, setGpsCoords] = useState<[number, number] | null>(null)
  const [gpsErrorKey, setGpsErrorKey] = useState<string | null>(null)

  const phaseStartRef = useRef<{ key: string; startedAtMs: number }>({
    key: '',
    startedAtMs: 0,
  })

  const phaseKey = tripId && status ? `${tripId}:${status}` : ''

  useEffect(() => {
    if (!tripId || (status !== 'accepted' && status !== 'in_progress')) {
      return
    }

    const durationMs = status === 'accepted' ? APPROACH_DURATION_MS : IN_TRIP_DURATION_MS
    const maxProgress = status === 'accepted' ? 0.96 : 0.99

    if (phaseStartRef.current.key !== phaseKey) {
      phaseStartRef.current = { key: phaseKey, startedAtMs: Date.now() }
    }

    const startedAt = phaseStartRef.current.startedAtMs
    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - startedAt
      const next = Math.min(maxProgress, Math.max(0, elapsed / durationMs))
      setPhaseTick({ key: phaseKey, value: next })
      if (next >= maxProgress) {
        window.clearInterval(intervalId)
      }
    }, TICK_MS)

    return () => window.clearInterval(intervalId)
  }, [tripId, status, phaseKey])

  useEffect(() => {
    if (!useLiveGps || status !== 'in_progress') {
      return
    }
    if (!navigator.geolocation) {
      return
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        setGpsErrorKey(null)
        setGpsCoords([position.coords.latitude, position.coords.longitude])
      },
      () => {
        setGpsErrorKey('trip.gpsUnavailable')
        setUseLiveGps(false)
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10_000 },
    )

    return () => navigator.geolocation.clearWatch(watchId)
  }, [useLiveGps, status])

  const toggleLiveGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsErrorKey('trip.gpsUnavailable')
      setUseLiveGps(false)
      return
    }
    setGpsErrorKey(null)
    setUseLiveGps((prev) => {
      const next = !prev
      if (!next) setGpsCoords(null)
      return next
    })
  }, [])

  let progress = 0
  if (status === 'driver_arrived' || status === 'completed') {
    progress = 1
  } else if (status === 'accepted' || status === 'in_progress') {
    progress = phaseTick.key === phaseKey ? phaseTick.value : 0
  } else if (status === 'cancelled') {
    progress = phaseTick.key === phaseKey ? phaseTick.value : 0
  }

  return {
    progress,
    useLiveGps: status === 'in_progress' && useLiveGps,
    gpsCoords: status === 'in_progress' && useLiveGps ? gpsCoords : null,
    gpsErrorKey,
    toggleLiveGps,
  }
}

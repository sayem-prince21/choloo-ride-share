import type { Coordinates } from '@choloo/types'
import * as Location from 'expo-location'
import { useEffect, useState } from 'react'

type LocationState =
  { status: 'loading' } | { status: 'denied' } | { status: 'ready'; coords: Coordinates }

/** Asks for foreground location permission once, then returns the phone's position. */
export function useCurrentLocation(): LocationState {
  const [state, setState] = useState<LocationState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    async function load() {
      const permission = await Location.requestForegroundPermissionsAsync()
      if (permission.status !== 'granted') {
        if (!cancelled) setState({ status: 'denied' })
        return
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      })
      if (!cancelled) {
        setState({
          status: 'ready',
          coords: { lat: position.coords.latitude, lng: position.coords.longitude },
        })
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  return state
}

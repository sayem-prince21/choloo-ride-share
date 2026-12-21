import type { Coordinates } from '@choloo/types'
import * as Location from 'expo-location'

/** How long SOS may wait for a fresh GPS fix before sending without one. */
const FRESH_FIX_TIMEOUT_MS = 4000

/**
 * The phone's position for SOS: a recent cached fix if there is one, else a fresh one,
 * else null. Never asks for permission and never waits more than a few seconds.
 */
export async function quickLocation(): Promise<Coordinates | null> {
  const permission = await Location.getForegroundPermissionsAsync()
  if (!permission.granted) return null
  const recent = await Location.getLastKnownPositionAsync({ maxAge: 60_000 })
  const position =
    recent ??
    (await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), FRESH_FIX_TIMEOUT_MS)),
    ]))
  return position ? { lat: position.coords.latitude, lng: position.coords.longitude } : null
}

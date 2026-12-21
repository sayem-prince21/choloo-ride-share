/**
 * Runs in the background, even when the driver app is closed or the screen is off.
 * It must be imported once at startup (src/app/_layout.tsx) so the task is defined
 * before the operating system wakes the app to deliver locations.
 */
import { createHttpClient, readSession, refreshSession } from '@choloo/mobile-core'
import type { DriverLocationUpdate } from '@choloo/types'
import type { LocationObject } from 'expo-location'
import * as TaskManager from 'expo-task-manager'
import { API_BASE_URL } from '../../shared/api'
import { SESSION_STORAGE_KEY } from '../../shared/session'

export const LOCATION_TASK = 'choloo-driver-location'

interface LocationTaskData {
  locations: LocationObject[]
}

TaskManager.defineTask<LocationTaskData>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return
  const latest = data.locations.at(-1)
  if (!latest) return

  // The UI may not be running, so read the token straight from secure storage.
  let session = await readSession(SESSION_STORAGE_KEY)
  if (!session) return

  const http = createHttpClient({
    baseUrl: API_BASE_URL,
    getToken: () => session?.accessToken,
    // Access tokens last 15 minutes; a shift lasts hours.
    refresh: async () => {
      session = await refreshSession(API_BASE_URL, SESSION_STORAGE_KEY)
      return session !== null
    },
    onUnauthorized: () => {},
  })
  const update: DriverLocationUpdate = {
    lat: latest.coords.latitude,
    lng: latest.coords.longitude,
    heading: latest.coords.heading ?? undefined,
    speed: latest.coords.speed ?? undefined,
  }

  try {
    await http('/drivers/me/location', { method: 'PUT', body: JSON.stringify(update) })
  } catch {
    // A missed ping is fine: the next one follows in a few seconds.
  }
})

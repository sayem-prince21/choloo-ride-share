/**
 * Runs in the background, even when the driver app is closed or the screen is off.
 * It must be imported once at startup (src/app/_layout.tsx) so the task is defined
 * before the operating system wakes the app to deliver locations.
 */
import { ApiError, createHttpClient, readSession, refreshSession } from '@choloo/mobile-core'
import type { DriverLocationUpdate } from '@choloo/types'
import type { LocationObject } from 'expo-location'
import * as Location from 'expo-location'
import * as TaskManager from 'expo-task-manager'
import { API_BASE_URL } from '../../shared/api'
import { SESSION_STORAGE_KEY } from '../../shared/session'

export const LOCATION_TASK = 'choloo-driver-location'

interface LocationTaskData {
  locations: LocationObject[]
}

/**
 * Back-off when sending fails (no signal in a lift, a flooded road, server trouble):
 * skip pings for 4 s, 8 s, 16 s… up to a minute, instead of hammering a weak network
 * and the battery. The first ping that gets through resets it.
 */
const BACKOFF_START_MS = 4000
const BACKOFF_MAX_MS = 60_000
let failures = 0
let nextTryAt = 0

TaskManager.defineTask<LocationTaskData>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return
  const latest = data.locations.at(-1)
  if (!latest) return
  if (Date.now() < nextTryAt) return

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
    // Android only; the server refuses these and counts them against the driver.
    mocked: latest.mocked ?? undefined,
  }

  try {
    await http('/drivers/me/location', { method: 'PUT', body: JSON.stringify(update) })
    failures = 0
    nextTryAt = 0
  } catch (error) {
    // 409: taken offline (missed requests). 403: paused for a location check.
    // 422: the location was refused as fake. In all three, stop GPS until the driver taps
    // "Go online" again, which says why (sending more would only add strikes).
    if (error instanceof ApiError && [403, 409, 422].includes(error.status)) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => undefined)
      return
    }
    failures += 1
    nextTryAt = Date.now() + Math.min(BACKOFF_MAX_MS, BACKOFF_START_MS * 2 ** (failures - 1))
  }
})

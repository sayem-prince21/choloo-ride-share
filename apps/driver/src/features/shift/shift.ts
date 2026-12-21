import * as Location from 'expo-location'
import { http } from '../../shared/api'
import { LOCATION_TASK } from './location-task'

/** How often the phone reports its position while online. */
const UPDATE_EVERY_MS = 4000
const MIN_DISTANCE_METERS = 10

export type StartShiftResult = 'started' | 'permission-denied'

export async function startShift(notification: {
  title: string
  body: string
}): Promise<StartShiftResult> {
  const foreground = await Location.requestForegroundPermissionsAsync()
  if (foreground.status !== 'granted') return 'permission-denied'
  const background = await Location.requestBackgroundPermissionsAsync()
  if (background.status !== 'granted') return 'permission-denied'

  // Lifts a "taken offline for missed requests" mark, if there is one.
  await http('/drivers/me/location/online', { method: 'POST' })

  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: UPDATE_EVERY_MS,
    distanceInterval: MIN_DISTANCE_METERS,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
    // Android shows this notification for as long as the driver is online (required by the OS).
    foregroundService: {
      notificationTitle: notification.title,
      notificationBody: notification.body,
    },
  })
  return 'started'
}

export async function stopShift(): Promise<void> {
  await stopLocationUpdates()
  await http('/drivers/me/location', { method: 'DELETE' })
}

/** Stops GPS on the phone only (the server already knows the driver is offline). */
export async function stopLocationUpdates(): Promise<void> {
  if (await isOnShift()) await Location.stopLocationUpdatesAsync(LOCATION_TASK)
}

export function isOnShift(): Promise<boolean> {
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)
}

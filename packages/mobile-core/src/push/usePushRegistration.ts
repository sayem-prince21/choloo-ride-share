import type { Language } from '@choloo/types'
import * as Notifications from 'expo-notifications'
import { useEffect } from 'react'
import { Platform } from 'react-native'
import type { Http } from '../api/http'

// Show notifications even when the app is open, so a new ride request is never missed.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

/**
 * Asks for notification permission and tells the API this phone's push token.
 * Quietly does nothing on simulators, when the permission is refused, or when the
 * project has no Expo project id yet: push is a bonus, never a reason to fail.
 */
export function usePushRegistration(http: Http, language: Language, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    void register(http, language)
  }, [http, language, enabled])
}

async function register(http: Http, language: Language): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('trips', {
        name: 'Trips',
        importance: Notifications.AndroidImportance.MAX,
      })
    }
    const existing = await Notifications.getPermissionsAsync()
    const granted = existing.granted || (await Notifications.requestPermissionsAsync()).granted
    if (!granted) return

    const { data: token } = await Notifications.getExpoPushTokenAsync()
    await http('/devices', {
      method: 'POST',
      body: JSON.stringify({
        token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        language,
      }),
    })
  } catch {
    // See the doc comment above.
  }
}

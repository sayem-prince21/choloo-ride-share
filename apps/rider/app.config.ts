import type { ExpoConfig } from 'expo/config'

// Secrets come from the environment (.env locally, EAS secrets in CI), never from git.
const googleMapsApiKey = process.env.GOOGLE_MAPS_API_KEY

const config: ExpoConfig = {
  name: 'Choloo',
  slug: 'choloo-rider',
  scheme: 'choloo-rider',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  android: {
    package: 'com.choloo.rider',
    config: { googleMaps: { apiKey: googleMapsApiKey } },
  },
  ios: {
    bundleIdentifier: 'com.choloo.rider',
    config: { googleMapsApiKey },
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-localization',
    'expo-notifications',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Choloo uses your location to set your pickup point and find drivers near you.',
      },
    ],
  ],
}

export default config

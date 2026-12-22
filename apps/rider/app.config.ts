import type { ExpoConfig } from 'expo/config'

// Secrets come from the environment (.env locally, EAS secrets in CI), never from git.
const googleMapsApiKey = process.env.GOOGLE_MAPS_API_KEY

/**
 * APP_VARIANT=preview makes a test build: its own app id (installs next to the store app),
 * "(Test)" in the name, and plain-HTTP allowed so it can talk to an API on your own computer
 * over Wi-Fi (http://192.168.x.x:3000). Store builds never allow plain HTTP.
 */
const preview = process.env.APP_VARIANT === 'preview'
const BRAND = '#0B8A5A'

const config: ExpoConfig = {
  name: preview ? 'Choloo (Test)' : 'Choloo',
  slug: 'choloo-rider',
  scheme: 'choloo-rider',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  android: {
    package: preview ? 'com.choloo.rider.preview' : 'com.choloo.rider',
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: BRAND },
    config: { googleMaps: { apiKey: googleMapsApiKey } },
  },
  ios: {
    bundleIdentifier: preview ? 'com.choloo.rider.preview' : 'com.choloo.rider',
    config: { googleMapsApiKey },
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 180, backgroundColor: BRAND },
    ],
    ['expo-build-properties', { android: { usesCleartextTraffic: preview } }],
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

import type { ExpoConfig } from 'expo/config'

// Secrets come from the environment (.env locally, EAS secrets in CI), never from git.
const googleMapsApiKey = process.env.GOOGLE_MAPS_API_KEY

/**
 * APP_VARIANT=preview makes a test build: its own app id (installs next to the store app),
 * "(Test)" in the name, and plain-HTTP allowed so it can talk to an API on your own computer
 * over Wi-Fi (http://192.168.x.x:3000). Store builds never allow plain HTTP.
 */
const preview = process.env.APP_VARIANT === 'preview'
const BRAND = '#1F2937'

const config: ExpoConfig = {
  name: preview ? 'Choloo Driver (Test)' : 'Choloo Driver',
  slug: 'choloo-driver',
  scheme: 'choloo-driver',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  android: {
    package: preview ? 'com.choloo.driver.preview' : 'com.choloo.driver',
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: BRAND },
    config: { googleMaps: { apiKey: googleMapsApiKey } },
  },
  ios: {
    bundleIdentifier: preview ? 'com.choloo.driver.preview' : 'com.choloo.driver',
    config: { googleMapsApiKey },
    infoPlist: { UIBackgroundModes: ['location'] },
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
      'expo-image-picker',
      {
        cameraPermission: 'Choloo needs the camera to photograph your documents and take a selfie.',
        photosPermission: 'Choloo needs your photos to upload your documents.',
      },
    ],
    [
      'expo-location',
      {
        // The driver app must keep sharing location while the phone is in a pocket.
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
        locationAlwaysAndWhenInUsePermission:
          'Choloo Driver shares your location while you are online so riders nearby can find you.',
      },
    ],
  ],
}

export default config

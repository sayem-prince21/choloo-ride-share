import type { ExpoConfig } from 'expo/config'

// Secrets come from the environment (.env locally, EAS secrets in CI), never from git.
const googleMapsApiKey = process.env.GOOGLE_MAPS_API_KEY

const config: ExpoConfig = {
  name: 'Choloo Driver',
  slug: 'choloo-driver',
  scheme: 'choloo-driver',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  android: {
    package: 'com.choloo.driver',
    config: { googleMaps: { apiKey: googleMapsApiKey } },
  },
  ios: {
    bundleIdentifier: 'com.choloo.driver',
    config: { googleMapsApiKey },
    infoPlist: { UIBackgroundModes: ['location'] },
  },
  plugins: [
    'expo-router',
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

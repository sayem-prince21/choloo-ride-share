import type { ExpoConfig } from 'expo/config'

const config: ExpoConfig = {
  name: 'Choloo Driver',
  slug: 'choloo-driver',
  scheme: 'choloo-driver',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  android: { package: 'com.choloo.driver' },
  ios: {
    bundleIdentifier: 'com.choloo.driver',
    infoPlist: { UIBackgroundModes: ['location'] },
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-localization',
    'expo-notifications',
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

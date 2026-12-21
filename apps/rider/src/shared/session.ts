import { createSessionStore } from '@choloo/mobile-core'

export const useSession = createSessionStore(
  'choloo.rider.session',
  process.env.EXPO_PUBLIC_API_URL ?? '',
)

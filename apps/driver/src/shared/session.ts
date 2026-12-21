import { createSessionStore } from '@choloo/mobile-core'

export const SESSION_STORAGE_KEY = 'choloo.driver.session'

export const useSession = createSessionStore(
  SESSION_STORAGE_KEY,
  process.env.EXPO_PUBLIC_API_URL ?? '',
)

import { createAuthApi, createHttpClient } from '@choloo/mobile-core'
import { useSession } from './session'

const baseUrl = process.env.EXPO_PUBLIC_API_URL
if (!baseUrl) throw new Error('EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env.')

export const http = createHttpClient({
  baseUrl,
  getToken: () => useSession.getState().session?.accessToken,
  onUnauthorized: () => void useSession.getState().signOut(),
})

export const authApi = createAuthApi(http)

import {
  createAuthApi,
  createHttpClient,
  createRealtimeClient,
  createTripApi,
} from '@choloo/mobile-core'
import { useSession } from './session'

const url = process.env.EXPO_PUBLIC_API_URL
if (!url) throw new Error('EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env.')
export const API_BASE_URL: string = url

export const http = createHttpClient({
  baseUrl: API_BASE_URL,
  getToken: () => useSession.getState().session?.accessToken,
  refresh: () => useSession.getState().refresh(),
  onUnauthorized: () => void useSession.getState().signOut(),
})

export const authApi = createAuthApi(http)
export const tripApi = createTripApi(http)
export const realtime = createRealtimeClient(
  API_BASE_URL,
  () => void useSession.getState().refresh(),
)

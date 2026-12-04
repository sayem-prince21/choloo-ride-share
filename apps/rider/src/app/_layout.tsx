import { initI18n } from '@choloo/mobile-core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { riderStrings } from '../shared/i18n'
import { useSession } from '../shared/session'

initI18n(riderStrings)

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2 } } })

export default function RootLayout() {
  const hydrated = useSession((state) => state.hydrated)
  const hydrate = useSession((state) => state.hydrate)

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  // Show nothing until we know whether the rider is signed in, to avoid a flash of the wrong screen.
  if (!hydrated) return null

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false }} />
      </SafeAreaProvider>
    </QueryClientProvider>
  )
}

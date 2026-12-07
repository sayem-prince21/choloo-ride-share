import { ACTIVE_TRIP_KEY, colors } from '@choloo/mobile-core'
import type { Trip } from '@choloo/types'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ActivityIndicator } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { tripApi } from '../../shared/api'
import { RequestTripScreen } from '../../features/trip/RequestTripScreen'
import { TripScreen } from '../../features/trip/TripScreen'

export default function HomeScreen() {
  const queryClient = useQueryClient()
  // On start-up, resume a trip that is already running. Live updates keep it fresh afterwards.
  const active = useQuery({
    queryKey: ACTIVE_TRIP_KEY,
    queryFn: tripApi.active,
    staleTime: Infinity,
  })
  const setActive = (trip: Trip | null) => queryClient.setQueryData(ACTIVE_TRIP_KEY, trip)

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
      {active.isPending ? (
        <ActivityIndicator style={{ flex: 1 }} color={colors.brand} size="large" />
      ) : active.data ? (
        <TripScreen trip={active.data} onDismiss={() => setActive(null)} />
      ) : (
        <RequestTripScreen onRequested={setActive} />
      )}
    </SafeAreaView>
  )
}

import { ACTIVE_TRIP_KEY, colors } from '@choloo/mobile-core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ActivityIndicator } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ShiftScreen } from '../../features/shift/ShiftScreen'
import { DriverTripScreen } from '../../features/trip/DriverTripScreen'
import { tripApi } from '../../shared/api'

export default function HomeScreen() {
  const queryClient = useQueryClient()
  // Resume a trip that is already running; live updates keep it fresh afterwards.
  const active = useQuery({
    queryKey: ACTIVE_TRIP_KEY,
    queryFn: tripApi.active,
    staleTime: Infinity,
  })

  return (
    <SafeAreaView style={{ flex: 1 }}>
      {active.isPending ? (
        <ActivityIndicator style={{ flex: 1 }} color={colors.brand} size="large" />
      ) : active.data ? (
        <DriverTripScreen
          trip={active.data}
          onDismiss={() => queryClient.setQueryData(ACTIVE_TRIP_KEY, null)}
        />
      ) : (
        <ShiftScreen />
      )}
    </SafeAreaView>
  )
}

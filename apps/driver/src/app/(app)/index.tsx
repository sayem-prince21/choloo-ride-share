import { ACTIVE_TRIP_KEY, colors } from '@choloo/mobile-core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ActivityIndicator } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { JoinAsDriverScreen } from '../../features/kyc/JoinAsDriverScreen'
import { KYC_KEY, kycApi } from '../../features/kyc/kyc-api'
import { KycScreen } from '../../features/kyc/KycScreen'
import { ShiftScreen } from '../../features/shift/ShiftScreen'
import { DriverTripScreen } from '../../features/trip/DriverTripScreen'
import { tripApi } from '../../shared/api'
import { useSession } from '../../shared/session'

/**
 * Not a driver yet → join. Not approved → verification. Approved → shift and trips.
 */
export default function HomeScreen() {
  const queryClient = useQueryClient()
  const role = useSession((state) => state.session?.user.role)
  const isDriver = role === 'driver'

  const kyc = useQuery({ queryKey: KYC_KEY, queryFn: kycApi.overview, enabled: isDriver })
  const approved = kyc.data?.status === 'approved'
  // Resume a trip that is already running; live updates keep it fresh afterwards.
  const active = useQuery({
    queryKey: ACTIVE_TRIP_KEY,
    queryFn: tripApi.active,
    staleTime: Infinity,
    enabled: approved,
  })

  const loading = isDriver && (kyc.isPending || (approved && active.isPending))
  return (
    <SafeAreaView style={{ flex: 1 }}>
      {!isDriver ? (
        <JoinAsDriverScreen />
      ) : loading ? (
        <ActivityIndicator style={{ flex: 1 }} color={colors.brand} size="large" />
      ) : kyc.data && !approved ? (
        <KycScreen kyc={kyc.data} />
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

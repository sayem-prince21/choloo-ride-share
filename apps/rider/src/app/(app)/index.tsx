import type { Trip } from '@choloo/types'
import { useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import { RequestTripScreen } from '../../features/trip/RequestTripScreen'
import { TripStatusScreen } from '../../features/trip/TripStatusScreen'

export default function HomeScreen() {
  const [activeTrip, setActiveTrip] = useState<Trip>()

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
      {activeTrip ? (
        <TripStatusScreen initialTrip={activeTrip} onFinished={() => setActiveTrip(undefined)} />
      ) : (
        <RequestTripScreen onRequested={setActiveTrip} />
      )}
    </SafeAreaView>
  )
}

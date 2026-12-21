import { SafeAreaView } from 'react-native-safe-area-context'
import { ScheduledRidesScreen } from '../../features/trip/ScheduledRidesScreen'

export default function Scheduled() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScheduledRidesScreen />
    </SafeAreaView>
  )
}

import { SafeAreaView } from 'react-native-safe-area-context'
import { EarningsScreen } from '../../features/earnings/EarningsScreen'
import { useSession } from '../../shared/session'

export default function Earnings() {
  const phone = useSession((state) => state.session?.user.phone ?? '')
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <EarningsScreen phone={phone} />
    </SafeAreaView>
  )
}

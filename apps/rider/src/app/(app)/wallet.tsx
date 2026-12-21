import { SafeAreaView } from 'react-native-safe-area-context'
import { WalletScreen } from '../../features/wallet/WalletScreen'

export default function Wallet() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <WalletScreen />
    </SafeAreaView>
  )
}

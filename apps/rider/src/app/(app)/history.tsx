import { SafeAreaView } from 'react-native-safe-area-context'
import { HistoryScreen } from '../../features/history/HistoryScreen'

export default function History() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <HistoryScreen />
    </SafeAreaView>
  )
}

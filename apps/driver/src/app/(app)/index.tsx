import { SafeAreaView } from 'react-native-safe-area-context'
import { ShiftScreen } from '../../features/shift/ShiftScreen'

export default function HomeScreen() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ShiftScreen />
    </SafeAreaView>
  )
}

import { SafeAreaView } from 'react-native-safe-area-context'
import { HeatmapScreen } from '../../features/heatmap/HeatmapScreen'

export default function Heatmap() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <HeatmapScreen />
    </SafeAreaView>
  )
}

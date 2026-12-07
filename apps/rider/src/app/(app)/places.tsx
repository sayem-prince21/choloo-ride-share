import { SafeAreaView } from 'react-native-safe-area-context'
import { SavedPlacesScreen } from '../../features/places/SavedPlacesScreen'

export default function Places() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <SavedPlacesScreen />
    </SafeAreaView>
  )
}

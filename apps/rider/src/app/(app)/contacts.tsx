import { TrustedContactsScreen } from '@choloo/mobile-core'
import { SafeAreaView } from 'react-native-safe-area-context'
import { tripApi } from '../../shared/api'

export default function Contacts() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <TrustedContactsScreen api={tripApi} />
    </SafeAreaView>
  )
}

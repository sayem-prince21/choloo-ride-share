import { HelpHome } from '@choloo/mobile-core'
import { router } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { realtime, tripApi } from '../../../shared/api'

export default function Help() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <HelpHome
        api={tripApi}
        realtime={realtime}
        onOpen={(id) => router.push(`/support/${id}`)}
        onNew={() => router.push('/support/new')}
      />
    </SafeAreaView>
  )
}

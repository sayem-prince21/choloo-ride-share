import { TicketThread } from '@choloo/mobile-core'
import { useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { realtime, tripApi } from '../../../shared/api'

export default function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <TicketThread api={tripApi} realtime={realtime} ticketId={id} />
    </SafeAreaView>
  )
}

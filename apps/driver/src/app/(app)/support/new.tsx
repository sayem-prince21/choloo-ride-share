import { NewTicketForm } from '@choloo/mobile-core'
import { router, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { tripApi } from '../../../shared/api'

/** Opened from Help, or with ?tripId= from a ride to report a problem with it. */
export default function NewTicket() {
  const { tripId } = useLocalSearchParams<{ tripId?: string }>()
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <NewTicketForm
        api={tripApi}
        side="driver"
        tripId={tripId}
        onCreated={(ticket) => router.replace(`/support/${ticket.id}`)}
      />
    </SafeAreaView>
  )
}

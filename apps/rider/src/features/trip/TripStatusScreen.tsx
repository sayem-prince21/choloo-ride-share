import { Button, colors, formatTaka, spacing } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import type { Trip } from '@choloo/types'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { tripApi } from './api'

/** Polling until live updates arrive over WebSocket. */
const POLL_EVERY_MS = 5000
const CANCELLABLE: Trip['status'][] = ['requested', 'accepted', 'driver_arrived']

interface TripStatusScreenProps {
  initialTrip: Trip
  onFinished: () => void
}

export function TripStatusScreen({ initialTrip, onFinished }: TripStatusScreenProps) {
  const { t, i18n } = useTranslation()
  const trip = useQuery({
    queryKey: ['trip', initialTrip.id],
    queryFn: () => tripApi.get(initialTrip.id),
    initialData: initialTrip,
    refetchInterval: (query) =>
      query.state.data && isFinished(query.state.data) ? false : POLL_EVERY_MS,
  })
  const cancel = useMutation({
    mutationFn: () => tripApi.cancel(initialTrip.id),
    onSuccess: () => void trip.refetch(),
  })

  const current = trip.data
  return (
    <View style={styles.container}>
      {current.status === 'requested' && <ActivityIndicator color={colors.brand} size="large" />}
      <Text style={styles.status}>{t(`trip.status.${current.status}`)}</Text>
      <Text style={styles.fare}>
        {t('trip.fare', { fare: formatTaka(current.quotedFare, i18n.language as Language) })}
      </Text>
      {CANCELLABLE.includes(current.status) && (
        <Button
          label={t('trip.cancel')}
          onPress={() => cancel.mutate()}
          loading={cancel.isPending}
          variant="secondary"
        />
      )}
      {isFinished(current) && <Button label={t('trip.done')} onPress={onFinished} />}
    </View>
  )
}

function isFinished(trip: Trip): boolean {
  return trip.status === 'completed' || trip.status === 'cancelled'
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', gap: spacing.lg, padding: spacing.lg },
  status: { color: colors.text, fontSize: 24, fontWeight: '600', textAlign: 'center' },
  fare: { color: colors.muted, fontSize: 16, textAlign: 'center' },
})

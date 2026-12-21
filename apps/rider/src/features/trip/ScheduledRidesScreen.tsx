import { Button, colors, formatTaka, radius, spacing } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import type { ScheduledRide } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { FlatList, StyleSheet, Text, View } from 'react-native'
import { tripApi } from '../../shared/api'

const KEY = ['scheduled-rides']

/** Rides booked ahead: when, where, and cancel while still waiting. */
export function ScheduledRidesScreen() {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const queryClient = useQueryClient()
  const rides = useQuery({ queryKey: KEY, queryFn: tripApi.scheduledRides })
  const cancel = useMutation({
    mutationFn: tripApi.cancelScheduled,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
  const when = (ride: ScheduledRide) =>
    new Date(ride.scheduledFor).toLocaleString(language === 'bn' ? 'bn-BD' : 'en-BD', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Dhaka',
    })

  return (
    <FlatList
      contentContainerStyle={styles.container}
      data={rides.data ?? []}
      keyExtractor={(ride) => ride.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.back} onPress={() => router.back()}>
            {t('common.back')}
          </Text>
          <Text style={styles.title}>{t('schedule.title')}</Text>
          {rides.data?.length === 0 && <Text style={styles.muted}>{t('schedule.empty')}</Text>}
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.card}>
          <Text style={styles.when}>{when(item)}</Text>
          <Text style={styles.status}>{t(`schedule.status.${item.status}`)}</Text>
          <Text style={styles.address}>{item.pickup.address}</Text>
          {item.stops.map((stop, index) => (
            <Text key={index} style={styles.muted}>
              · {stop.address}
            </Text>
          ))}
          <Text style={styles.address}>→ {item.dropoff.address}</Text>
          <Text style={styles.muted}>
            {t('schedule.estimate', { amount: formatTaka(item.estimatedFarePoisha, language) })}
          </Text>
          {item.status === 'scheduled' && (
            <Button
              label={t('schedule.cancel')}
              variant="secondary"
              onPress={() => cancel.mutate(item.id)}
              loading={cancel.isPending && cancel.variables === item.id}
            />
          )}
        </View>
      )}
    />
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, padding: spacing.lg },
  header: { gap: spacing.sm, marginBottom: spacing.sm },
  back: { color: colors.brandDark, fontSize: 16, fontWeight: '600' },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  when: { color: colors.text, fontSize: 18, fontWeight: '700' },
  status: { color: colors.brandDark, fontWeight: '600' },
  address: { color: colors.text, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 14 },
})

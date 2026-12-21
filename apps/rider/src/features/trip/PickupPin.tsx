import { colors, formatNumber, radius, spacing, useRealtimeEvent } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { REALTIME_EVENTS } from '@choloo/types'
import type { Trip } from '@choloo/types'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { realtime, tripApi } from '../../shared/api'

const SHOW_WHEN: Trip['status'][] = ['accepted', 'driver_arrived']
const pinKey = (tripId: string) => ['pickup-pin', tripId]

/**
 * The 4-digit code the rider tells the driver at pickup. The driver can't start the
 * ride without it, so nobody gets into, or drives off with, the wrong ride.
 */
export function PickupPin({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const visible = SHOW_WHEN.includes(trip.status)

  // Arrives live when the driver accepts; fetched after an app restart.
  const pin = useQuery({
    queryKey: pinKey(trip.id),
    queryFn: () => tripApi.pickupPin(trip.id),
    enabled: visible,
    staleTime: Infinity,
  })
  useRealtimeEvent<{ tripId: string; pin: string }>(
    realtime,
    REALTIME_EVENTS.pickupPin,
    (event) => {
      if (event.tripId === trip.id) queryClient.setQueryData(pinKey(trip.id), { pin: event.pin })
    },
  )

  if (!visible || !pin.data) return null
  // Digits spaced so they can be read out to the driver one by one.
  const digits = [...pin.data.pin].map((digit) =>
    formatNumber(Number(digit), i18n.language as Language),
  )
  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={t('pin.a11y', { pin: digits.join(' ') })}
    >
      <Text style={styles.label}>{t('pin.title')}</Text>
      <Text style={styles.pin}>{digits.join(' ')}</Text>
      <Text style={styles.hint}>{t('pin.hint')}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.brand,
    backgroundColor: colors.background,
  },
  label: { color: colors.muted, fontSize: 14 },
  pin: { color: colors.text, fontSize: 36, fontWeight: '700', letterSpacing: 6 },
  hint: { color: colors.muted, fontSize: 13, textAlign: 'center' },
})

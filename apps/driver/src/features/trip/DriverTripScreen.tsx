import {
  ApiError,
  Button,
  SafetyActions,
  TextField,
  TripChat,
  colors,
  formatTaka,
  spacing,
  tripKey,
} from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import type { Place, Trip } from '@choloo/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { realtime, tripApi } from '../../shared/api'
import { quickLocation } from '../../shared/quick-location'
import { DriverPayment } from './DriverPayment'

const CANCELLABLE: Trip['status'][] = ['accepted', 'driver_arrived']

/** The trip the driver is on: where to go, and the one button for the next step. */
export function DriverTripScreen({ trip, onDismiss }: { trip: Trip; onDismiss: () => void }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()

  const [pin, setPin] = useState('')
  const step = useMutation({
    mutationFn: (action: 'arrived' | 'start' | 'complete' | 'cancel') =>
      action === 'start' ? tripApi.start(trip.id, pin) : tripApi[action](trip.id),
    onSuccess: (updated) => queryClient.setQueryData(tripKey(updated.id), updated),
  })
  const needsPin = trip.status === 'driver_arrived'

  // During the ride: the next stop not reached yet, then the drop-off.
  const nextStop = trip.stops.find((stop) => !stop.arrivedAt)
  const heading: Place = trip.status === 'in_progress' ? (nextStop ?? trip.dropoff) : trip.pickup
  const stop = useMutation({
    mutationFn: (position: number) => tripApi.stopArrived(trip.id, position),
    onSuccess: (updated) => queryClient.setQueryData(tripKey(updated.id), updated),
  })
  const finished = trip.status === 'completed' || trip.status === 'cancelled'
  const next = NEXT_ACTION[trip.status]

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.status}>{t(`driverTrip.status.${trip.status}`)}</Text>
      <Text style={styles.fare}>{formatTaka(trip.fare.total, i18n.language as Language)}</Text>

      <View style={styles.card}>
        <Text style={styles.label}>{t('driverTrip.pickup')}</Text>
        <Text style={styles.address}>{trip.pickup.address}</Text>
        {trip.stops.map((s) => (
          <View key={s.position}>
            <Text style={styles.label}>
              {t('driverTrip.stop', { n: s.position })}
              {s.arrivedAt ? ` · ${t('driverTrip.stopDone')}` : ''}
            </Text>
            <Text style={[styles.address, s.arrivedAt && styles.done]}>{s.address}</Text>
          </View>
        ))}
        <Text style={styles.label}>{t('driverTrip.dropoff')}</Text>
        <Text style={styles.address}>{trip.dropoff.address}</Text>
      </View>

      {trip.status !== 'cancelled' && (
        <TripChat trip={trip} me="driver" api={tripApi} realtime={realtime} />
      )}
      {!finished && (
        <Button
          label={t('driverTrip.navigate')}
          variant="secondary"
          onPress={() => navigateTo(heading)}
        />
      )}
      {trip.status === 'in_progress' && nextStop && (
        <Button
          label={t('driverTrip.atStop', { n: nextStop.position })}
          variant="secondary"
          onPress={() => stop.mutate(nextStop.position)}
          loading={stop.isPending}
        />
      )}
      {needsPin && (
        <TextField
          label={t('driverTrip.pinLabel')}
          placeholder="••••"
          value={pin}
          onChangeText={(text) => setPin(text.replace(/\D/g, '').slice(0, 4))}
          keyboardType="number-pad"
          maxLength={4}
          textContentType="oneTimeCode"
          accessibilityHint={t('driverTrip.pinHint')}
        />
      )}
      {next && (
        <Button
          label={t(`driverTrip.action.${next}`)}
          onPress={() => step.mutate(next)}
          loading={step.isPending}
          disabled={needsPin && pin.length !== 4}
        />
      )}
      {CANCELLABLE.includes(trip.status) && (
        <Button
          label={t('driverTrip.cancel')}
          variant="secondary"
          onPress={() => step.mutate('cancel')}
          disabled={step.isPending}
        />
      )}
      <SafetyActions trip={trip} api={tripApi} getLocation={quickLocation} />
      <DriverPayment trip={trip} />
      {finished && <Button label={t('trip.done')} onPress={onDismiss} />}
      {step.error && <Text style={styles.error}>{errorText(step.error, t)}</Text>}
    </ScrollView>
  )
}

/** PIN mistakes in the driver's language; anything else as the server said it. */
function errorText(error: Error, t: (key: string) => string): string {
  if (!(error instanceof ApiError)) return t('error.generic')
  if (error.status === 422) return t('driverTrip.wrongPin')
  if (error.status === 429) return t('driverTrip.pinLocked')
  return error.message
}

const NEXT_ACTION: Partial<Record<Trip['status'], 'arrived' | 'start' | 'complete'>> = {
  accepted: 'arrived',
  driver_arrived: 'start',
  in_progress: 'complete',
}

/** Opens the phone's maps app with turn-by-turn directions. */
function navigateTo(place: Place): void {
  const target = `${place.lat},${place.lng}`
  const url =
    Platform.OS === 'ios'
      ? `http://maps.apple.com/?daddr=${target}`
      : `google.navigation:q=${target}`
  void Linking.openURL(url)
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, padding: spacing.lg },
  status: { color: colors.text, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  fare: { color: colors.brandDark, fontSize: 30, fontWeight: '700', textAlign: 'center' },
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { color: colors.muted, fontSize: 13, marginTop: spacing.xs },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
  address: { color: colors.text, fontSize: 17 },
  error: { color: colors.danger, textAlign: 'center' },
})

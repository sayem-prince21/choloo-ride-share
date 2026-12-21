import { ApiError, Button, colors, newIdempotencyKey, spacing } from '@choloo/mobile-core'
import { MAX_STOPS } from '@choloo/types'
import type {
  PaymentMethod,
  Place,
  RequestTripInput,
  ScheduleRideInput,
  Trip,
  VehicleType,
} from '@choloo/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import MapView, { Marker } from 'react-native-maps'
import { placesApi, tripApi } from '../../shared/api'
import { DestinationSearch } from '../places/DestinationSearch'
import { useCurrentLocation } from './useCurrentLocation'
import { FarePreview, promoWorks, useFareQuote } from './FarePreview'
import { SchedulePicker, toDhakaIso } from './SchedulePicker'
import type { ScheduleChoice } from './SchedulePicker'
import { PaymentPicker } from './PaymentPicker'
import { VehiclePicker } from './VehiclePicker'

/** How much map to show around the rider, in degrees (about 2 km). */
const MAP_SPAN = { latitudeDelta: 0.02, longitudeDelta: 0.02 }

interface RequestTripScreenProps {
  onRequested: (trip: Trip) => void
}

/**
 * Pickup = where the phone is. Destination = a searched place, a saved Home/Work,
 * or any point the rider taps on the map.
 */
export function RequestTripScreen({ onRequested }: RequestTripScreenProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const location = useCurrentLocation()
  const map = useRef<MapView>(null)
  const [destination, setDestination] = useState<Place>()
  const [vehicleType, setVehicleType] = useState<VehicleType>('bike')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [promoCode, setPromoCode] = useState<string>()
  const [useCredit, setUseCredit] = useState(true)
  const [stops, setStops] = useState<Place[]>([])
  // Where the next search result goes: the destination, or a stop on the way.
  const [picking, setPicking] = useState<'destination' | 'stop'>('destination')
  const [schedule, setSchedule] = useState<ScheduleChoice | null>(null)

  // One key per booking: tapping "Request" again after a network timeout re-sends the
  // same key, so the server can't create a second ride. A new choice gets a new key.
  const bookingKey = useRef(newIdempotencyKey())
  useEffect(() => {
    bookingKey.current = newIdempotencyKey()
  }, [destination, stops, vehicleType, paymentMethod, promoCode, useCredit, schedule])
  const request = useMutation({
    mutationFn: (input: RequestTripInput) => tripApi.request(input, bookingKey.current),
    onSuccess: (trip) => {
      bookingKey.current = newIdempotencyKey()
      onRequested(trip)
    },
  })
  const book = useMutation({
    mutationFn: (input: ScheduleRideInput) => tripApi.scheduleRide(input, bookingKey.current),
    onSuccess: () => {
      bookingKey.current = newIdempotencyKey()
      setSchedule(null)
      void queryClient.invalidateQueries({ queryKey: ['scheduled-rides'] })
      router.push('/scheduled')
    },
  })
  const save = useMutation({
    mutationFn: (label: 'home' | 'work') => placesApi.save({ label, place: destination as Place }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['saved-places'] }),
  })

  const quote = useFareQuote(
    location.status === 'ready'
      ? { ...location.coords, address: t('trip.currentLocation') }
      : undefined,
    stops,
    destination,
    vehicleType,
    promoCode,
  )

  if (location.status === 'loading') {
    return <ActivityIndicator style={styles.center} color={colors.brand} size="large" />
  }
  if (location.status === 'denied') {
    return <Text style={[styles.center, styles.message]}>{t('trip.needLocation')}</Text>
  }

  const pickup = location.coords

  function choose(place: Place) {
    if (picking === 'stop') {
      setStops((old) => [...old, place].slice(0, MAX_STOPS))
      setPicking('destination')
      return
    }
    setDestination(place)
    map.current?.animateToRegion({ latitude: place.lat, longitude: place.lng, ...MAP_SPAN })
  }

  function requestRide() {
    if (!destination) return
    const input: RequestTripInput = {
      pickup: { ...pickup, address: t('trip.currentLocation') },
      stops,
      dropoff: destination,
      vehicleType,
      paymentMethod,
      useCredit,
      // A code that doesn't apply is shown as such and left out of the booking.
      ...(promoCode && promoWorks(quote.data) && { promoCode }),
    }
    if (schedule) book.mutate({ ...input, scheduledFor: toDhakaIso(schedule) })
    else request.mutate(input)
  }
  const error = request.error ?? book.error

  return (
    <View style={styles.container}>
      <MapView
        ref={map}
        style={styles.map}
        initialRegion={{ latitude: pickup.lat, longitude: pickup.lng, ...MAP_SPAN }}
        showsUserLocation
        onPress={(event) => {
          const { latitude, longitude } = event.nativeEvent.coordinate
          setDestination({ lat: latitude, lng: longitude, address: t('trip.pinnedPlace') })
        }}
      >
        {destination && (
          <Marker coordinate={{ latitude: destination.lat, longitude: destination.lng }} />
        )}
      </MapView>

      <View style={styles.panel}>
        <View style={styles.links}>
          <Text style={styles.link} onPress={() => router.push('/history')}>
            {t('history.title')}
          </Text>
          <Text style={styles.link} onPress={() => router.push('/scheduled')}>
            {t('schedule.title')}
          </Text>
          <Text style={styles.link} onPress={() => router.push('/places')}>
            {t('places.title')}
          </Text>
          <Text style={styles.link} onPress={() => router.push('/contacts')}>
            {t('contacts.title')}
          </Text>
          <Text style={styles.link} onPress={() => router.push('/wallet')}>
            {t('wallet.title')}
          </Text>
          <Text style={styles.link} onPress={() => router.push('/support')}>
            {t('help.title')}
          </Text>
        </View>

        <DestinationSearch near={pickup} onPick={choose} />
        <Text style={styles.message}>
          {picking === 'stop'
            ? t('trip.findStop')
            : destination
              ? destination.address
              : t('trip.whereTo')}
        </Text>
        {stops.map((stop, index) => (
          <Text
            key={`${stop.lat},${stop.lng},${index}`}
            style={styles.stop}
            onPress={() => setStops((old) => old.filter((_, i) => i !== index))}
            accessibilityHint={t('trip.removeStop')}
          >
            {t('trip.stopN', { n: index + 1 })}: {stop.address} ✕
          </Text>
        ))}
        {destination && stops.length < MAX_STOPS && picking === 'destination' && (
          <Text style={styles.link} onPress={() => setPicking('stop')}>
            {t('trip.addStop')}
          </Text>
        )}
        {destination && (
          <View style={styles.saveRow}>
            <Text style={styles.link} onPress={() => save.mutate('home')}>
              {t('places.saveAsHome')}
            </Text>
            <Text style={styles.link} onPress={() => save.mutate('work')}>
              {t('places.saveAsWork')}
            </Text>
          </View>
        )}

        <VehiclePicker value={vehicleType} onChange={setVehicleType} />
        <PaymentPicker value={paymentMethod} onChange={setPaymentMethod} />
        {destination && (
          <FarePreview
            quote={quote.data}
            promoCode={promoCode}
            onPromoCode={setPromoCode}
            useCredit={useCredit}
            onUseCredit={setUseCredit}
          />
        )}
        <SchedulePicker value={schedule} onChange={setSchedule} />
        {error && (
          <Text style={styles.error}>
            {error instanceof ApiError ? error.message : t('error.generic')}
          </Text>
        )}
        <Button
          label={schedule ? t('schedule.book') : t('trip.request')}
          onPress={requestRide}
          disabled={!destination || picking === 'stop'}
          loading={request.isPending || book.isPending}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  panel: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  saveRow: { flexDirection: 'row', gap: spacing.lg },
  link: { color: colors.brandDark, fontSize: 14, fontWeight: '600' },
  stop: { color: colors.text, fontSize: 14 },
  center: { flex: 1, textAlign: 'center', textAlignVertical: 'center', padding: spacing.lg },
  message: { color: colors.text, fontSize: 15 },
  error: { color: colors.danger },
})

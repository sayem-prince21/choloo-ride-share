import { ApiError, Button, colors, newIdempotencyKey, spacing } from '@choloo/mobile-core'
import type { PaymentMethod, Place, RequestTripInput, Trip, VehicleType } from '@choloo/types'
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

  // One key per booking: tapping "Request" again after a network timeout re-sends the
  // same key, so the server can't create a second ride. A new choice gets a new key.
  const bookingKey = useRef(newIdempotencyKey())
  useEffect(() => {
    bookingKey.current = newIdempotencyKey()
  }, [destination, vehicleType, paymentMethod, promoCode, useCredit])
  const request = useMutation({
    mutationFn: (input: RequestTripInput) => tripApi.request(input, bookingKey.current),
    onSuccess: (trip) => {
      bookingKey.current = newIdempotencyKey()
      onRequested(trip)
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
    setDestination(place)
    map.current?.animateToRegion({ latitude: place.lat, longitude: place.lng, ...MAP_SPAN })
  }

  function requestRide() {
    if (!destination) return
    request.mutate({
      pickup: { ...pickup, address: t('trip.currentLocation') },
      dropoff: destination,
      vehicleType,
      paymentMethod,
      useCredit,
      // A code that doesn't apply is shown as such and left out of the booking.
      ...(promoCode && promoWorks(quote.data) && { promoCode }),
    })
  }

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
        <Text style={styles.message}>{destination ? destination.address : t('trip.whereTo')}</Text>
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
        {request.error && (
          <Text style={styles.error}>
            {request.error instanceof ApiError ? request.error.message : t('error.generic')}
          </Text>
        )}
        <Button
          label={t('trip.request')}
          onPress={requestRide}
          disabled={!destination}
          loading={request.isPending}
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
  center: { flex: 1, textAlign: 'center', textAlignVertical: 'center', padding: spacing.lg },
  message: { color: colors.text, fontSize: 15 },
  error: { color: colors.danger },
})

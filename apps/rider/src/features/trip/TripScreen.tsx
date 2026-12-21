import {
  Button,
  FareBreakdownView,
  SafetyActions,
  TripChat,
  colors,
  formatTaka,
  spacing,
  tripKey,
  useRealtimeEvent,
} from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { REALTIME_EVENTS } from '@choloo/types'
import type { Coordinates, DriverPosition, Trip } from '@choloo/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import MapView, { Marker } from 'react-native-maps'
import { realtime, tripApi } from '../../shared/api'
import { quickLocation } from '../../shared/quick-location'
import { DriverCard } from './DriverCard'
import { PaymentStatus } from './PaymentStatus'
import { PickupPin } from './PickupPin'
import { RatingForm } from './RatingForm'

const CANCELLABLE: Trip['status'][] = ['requested', 'accepted', 'driver_arrived']

interface TripScreenProps {
  trip: Trip
  onDismiss: () => void
}

/** The running trip: live status, the driver and where they are, fare, cancel, and rating at the end. */
export function TripScreen({ trip, onDismiss }: TripScreenProps) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [driverPosition, setDriverPosition] = useState<Coordinates>()
  const [showFare, setShowFare] = useState(false)

  useRealtimeEvent<DriverPosition>(realtime, REALTIME_EVENTS.driverPosition, (event) => {
    if (event.tripId === trip.id) setDriverPosition(event.position)
  })

  const cancel = useMutation({
    mutationFn: () => tripApi.cancel(trip.id),
    onSuccess: (updated) => queryClient.setQueryData(tripKey(updated.id), updated),
  })

  const finished = trip.status === 'completed' || trip.status === 'cancelled'
  const needsRating = trip.status === 'completed' && trip.riderRating === null
  const showDriverMarker = driverPosition && !finished

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        initialRegion={{
          latitude: trip.pickup.lat,
          longitude: trip.pickup.lng,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03,
        }}
      >
        <Marker
          coordinate={{ latitude: trip.pickup.lat, longitude: trip.pickup.lng }}
          title={trip.pickup.address}
          pinColor="green"
        />
        <Marker
          coordinate={{ latitude: trip.dropoff.lat, longitude: trip.dropoff.lng }}
          title={trip.dropoff.address}
        />
        {showDriverMarker && (
          <Marker
            coordinate={{ latitude: driverPosition.lat, longitude: driverPosition.lng }}
            title={trip.driver?.name ?? t('trip.driver')}
            pinColor="blue"
          />
        )}
      </MapView>

      <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent}>
        {trip.status === 'requested' && <ActivityIndicator color={colors.brand} size="large" />}
        <Text style={styles.status}>{t(`trip.status.${trip.status}`)}</Text>
        {trip.driver && trip.status !== 'cancelled' && <DriverCard driver={trip.driver} />}
        <PickupPin trip={trip} />
        <SafetyActions trip={trip} api={tripApi} getLocation={quickLocation} />
        {trip.status !== 'cancelled' && (
          <TripChat trip={trip} me="rider" api={tripApi} realtime={realtime} />
        )}

        <Text style={styles.route}>
          {trip.pickup.address} → {trip.dropoff.address}
        </Text>
        <Text style={styles.fare} onPress={() => setShowFare((value) => !value)}>
          {t(trip.status === 'completed' ? 'trip.fareFinal' : 'trip.fare', {
            fare: formatTaka(trip.fare.total, i18n.language as Language),
          })}
          {'  '}
          {showFare ? '▲' : '▼'}
        </Text>
        {showFare && <FareBreakdownView fare={trip.fare} />}
        {trip.discountPoisha + trip.creditPoisha > 0 && (
          <Text style={styles.route}>
            {[
              trip.discountPoisha > 0 &&
                t('trip.discountLine', {
                  amount: formatTaka(trip.discountPoisha, i18n.language as Language),
                }),
              trip.creditPoisha > 0 &&
                t('trip.creditLine', {
                  amount: formatTaka(trip.creditPoisha, i18n.language as Language),
                }),
              t('trip.dueLine', {
                amount: formatTaka(trip.amountDuePoisha, i18n.language as Language),
              }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        )}
        <PaymentStatus trip={trip} />

        {CANCELLABLE.includes(trip.status) && (
          <Button
            label={t('trip.cancel')}
            onPress={() => cancel.mutate()}
            loading={cancel.isPending}
            variant="secondary"
          />
        )}
        {needsRating ? (
          <RatingForm trip={trip} onDone={onDismiss} />
        ) : (
          finished && <Button label={t('trip.done')} onPress={onDismiss} />
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  panel: { maxHeight: '55%', backgroundColor: colors.surface },
  panelContent: { gap: spacing.md, padding: spacing.md },
  status: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  route: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  fare: { color: colors.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
})

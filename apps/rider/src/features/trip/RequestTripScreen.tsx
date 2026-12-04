import { ApiError, Button, colors, spacing } from '@choloo/mobile-core'
import type { Coordinates, Trip, VehicleType } from '@choloo/types'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import MapView, { Marker } from 'react-native-maps'
import { tripApi } from './api'
import { useCurrentLocation } from './useCurrentLocation'
import { VehiclePicker } from './VehiclePicker'

/** How much map to show around the rider, in degrees (about 2 km). */
const MAP_SPAN = { latitudeDelta: 0.02, longitudeDelta: 0.02 }

interface RequestTripScreenProps {
  onRequested: (trip: Trip) => void
}

/**
 * Pickup = where the phone is. Destination = where the rider taps on the map.
 * Next step: a search box with place suggestions (Google Places or Barikoi).
 */
export function RequestTripScreen({ onRequested }: RequestTripScreenProps) {
  const { t } = useTranslation()
  const location = useCurrentLocation()
  const [destination, setDestination] = useState<Coordinates>()
  const [vehicleType, setVehicleType] = useState<VehicleType>('bike')

  const request = useMutation({ mutationFn: tripApi.request, onSuccess: onRequested })

  if (location.status === 'loading') {
    return <ActivityIndicator style={styles.center} color={colors.brand} size="large" />
  }
  if (location.status === 'denied') {
    return <Text style={[styles.center, styles.message]}>{t('trip.needLocation')}</Text>
  }

  const pickup = location.coords

  function requestRide() {
    if (!destination) return
    request.mutate({
      pickup: { ...pickup, address: t('trip.currentLocation') },
      dropoff: { ...destination, address: t('trip.pinnedPlace') },
      vehicleType,
    })
  }

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        initialRegion={{ latitude: pickup.lat, longitude: pickup.lng, ...MAP_SPAN }}
        showsUserLocation
        onPress={(event) => {
          const { latitude, longitude } = event.nativeEvent.coordinate
          setDestination({ lat: latitude, lng: longitude })
        }}
      >
        {destination && (
          <Marker coordinate={{ latitude: destination.lat, longitude: destination.lng }} />
        )}
      </MapView>

      <View style={styles.panel}>
        <Text style={styles.message}>
          {destination ? t('trip.destinationSet') : t('trip.whereTo')}
        </Text>
        <VehiclePicker value={vehicleType} onChange={setVehicleType} />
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
  panel: { gap: spacing.md, padding: spacing.md, backgroundColor: colors.surface },
  center: { flex: 1, textAlign: 'center', textAlignVertical: 'center', padding: spacing.lg },
  message: { color: colors.text, fontSize: 16 },
  error: { color: colors.danger },
})

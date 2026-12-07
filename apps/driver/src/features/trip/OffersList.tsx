import {
  ApiError,
  Button,
  ACTIVE_TRIP_KEY,
  colors,
  formatTaka,
  radius,
  spacing,
  useRealtimeEvent,
} from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { REALTIME_EVENTS } from '@choloo/types'
import type { TripOffer } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { realtime, tripApi } from '../../shared/api'

const OFFERS_KEY = ['offers']
/** Safety net in case a socket message is missed on a weak connection. */
const REFETCH_EVERY_MS = 15_000

/** Ride requests near the driver. New ones arrive live; taken or cancelled ones disappear. */
export function OffersList() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: OFFERS_KEY })

  const offers = useQuery({
    queryKey: OFFERS_KEY,
    queryFn: tripApi.offers,
    refetchInterval: REFETCH_EVERY_MS,
  })
  useRealtimeEvent(realtime, REALTIME_EVENTS.tripOffered, refresh)
  useRealtimeEvent(realtime, REALTIME_EVENTS.offerWithdrawn, refresh)

  const accept = useMutation({
    mutationFn: tripApi.accept,
    onSuccess: (trip) => queryClient.setQueryData(ACTIVE_TRIP_KEY, trip),
    // Someone else was faster (409): the list is stale, so reload it.
    onError: refresh,
  })

  if (!offers.data?.length) return null
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>{t('offers.title')}</Text>
      {offers.data.map((offer) => (
        <OfferCard
          key={offer.trip.id}
          offer={offer}
          accepting={accept.isPending && accept.variables === offer.trip.id}
          onAccept={() => accept.mutate(offer.trip.id)}
        />
      ))}
      {accept.error && (
        <Text style={styles.error}>
          {accept.error instanceof ApiError ? accept.error.message : t('error.generic')}
        </Text>
      )}
    </View>
  )
}

function OfferCard({
  offer,
  accepting,
  onAccept,
}: {
  offer: TripOffer
  accepting: boolean
  onAccept: () => void
}) {
  const { t, i18n } = useTranslation()
  const { trip } = offer
  const km = (offer.distanceToPickupMeters / 1000).toFixed(1)
  return (
    <View style={styles.card}>
      <Text style={styles.fare}>{formatTaka(trip.fare.total, i18n.language as Language)}</Text>
      <Text style={styles.line}>{t('offers.pickupAway', { km })}</Text>
      <Text style={styles.line} numberOfLines={1}>
        {trip.pickup.address}
      </Text>
      <Text style={styles.line} numberOfLines={1}>
        → {trip.dropoff.address}
      </Text>
      <Button label={t('offers.accept')} onPress={onAccept} loading={accepting} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  heading: { color: colors.text, fontSize: 18, fontWeight: '700' },
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brand,
  },
  fare: { color: colors.text, fontSize: 24, fontWeight: '700' },
  line: { color: colors.muted, fontSize: 15 },
  error: { color: colors.danger },
})

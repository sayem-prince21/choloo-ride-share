import {
  ApiError,
  Button,
  ACTIVE_TRIP_KEY,
  colors,
  formatNumber,
  formatTaka,
  radius,
  spacing,
  useRealtimeEvent,
} from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { REALTIME_EVENTS } from '@choloo/types'
import type { TripOffer } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, Vibration, View } from 'react-native'
import { realtime, tripApi } from '../../shared/api'
import { forgetOffersExcept, offerDeadline, useTicker } from './useOfferCountdown'

const OFFERS_KEY = ['offers']
/** Safety net in case a socket message is missed on a weak connection. */
const REFETCH_EVERY_MS = 15_000
/** Short buzz pattern for a new request: easy to feel on a bike in traffic. */
const NEW_OFFER_BUZZ = [0, 400, 150, 400]

/**
 * Ride requests for this driver. Each has a short countdown; letting it run out counts
 * as a miss, and three misses in a row take the driver offline.
 */
export function OffersList() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: OFFERS_KEY })

  const offers = useQuery({
    queryKey: OFFERS_KEY,
    queryFn: tripApi.offers,
    refetchInterval: REFETCH_EVERY_MS,
  })
  useRealtimeEvent(realtime, REALTIME_EVENTS.tripOffered, () => {
    Vibration.vibrate(NEW_OFFER_BUZZ)
    void refresh()
  })
  useRealtimeEvent(realtime, REALTIME_EVENTS.offerWithdrawn, refresh)

  const list = useMemo(() => offers.data ?? [], [offers.data])
  useEffect(() => forgetOffersExcept(list.map((offer) => offer.trip.id)), [list])
  const now = useTicker(list.length > 0)
  const open = list.filter((offer) => offerDeadline(offer) > now)

  const accept = useMutation({
    mutationFn: tripApi.accept,
    onSuccess: (trip) => queryClient.setQueryData(ACTIVE_TRIP_KEY, trip),
    // Someone else was faster or time ran out: the list is stale, so reload it.
    onError: refresh,
  })
  const reject = useMutation({ mutationFn: tripApi.reject, onSettled: refresh })

  if (open.length === 0) return null
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>{t('offers.title')}</Text>
      {open.map((offer) => (
        <OfferCard
          key={offer.trip.id}
          offer={offer}
          now={now}
          busy={accept.isPending || reject.isPending}
          accepting={accept.isPending && accept.variables === offer.trip.id}
          onAccept={() => accept.mutate(offer.trip.id)}
          onReject={() => reject.mutate(offer.trip.id)}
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
  now,
  busy,
  accepting,
  onAccept,
  onReject,
}: {
  offer: TripOffer
  now: number
  busy: boolean
  accepting: boolean
  onAccept: () => void
  onReject: () => void
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const { trip } = offer
  const deadline = offerDeadline(offer)
  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000))
  // Full bar = the time the offer had when it reached this phone.
  const share = Math.min(1, (deadline - now) / Math.max(1, offer.secondsLeft * 1000))
  const km = formatNumber(Math.round(offer.distanceToPickupMeters / 100) / 10, language)
  const urgent = secondsLeft <= 5

  return (
    <View style={styles.card} accessibilityLabel={t('offers.a11y', { seconds: secondsLeft })}>
      <View style={styles.row}>
        <View>
          <Text style={styles.earnLabel}>{t('offers.youEarn')}</Text>
          <Text style={styles.earnings}>{formatTaka(offer.driverEarningsPoisha, language)}</Text>
        </View>
        <Text style={[styles.seconds, urgent && styles.secondsUrgent]}>
          {t('offers.secondsLeft', { seconds: formatNumber(secondsLeft, language) })}
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[styles.bar, urgent && styles.barUrgent, { width: `${Math.round(share * 100)}%` }]}
        />
      </View>

      <Text style={styles.line}>
        {t('offers.pickupEta', {
          minutes: formatNumber(offer.pickupEtaMinutes, language),
          km,
        })}
      </Text>
      <Text style={styles.address} numberOfLines={1}>
        {trip.pickup.address}
      </Text>
      <Text style={styles.address} numberOfLines={1}>
        → {trip.dropoff.address}
      </Text>
      {trip.stops.length > 0 && (
        <Text style={styles.line}>
          {t('offers.stops', {
            count: trip.stops.length,
            n: formatNumber(trip.stops.length, language),
          })}
        </Text>
      )}
      <Text style={styles.line}>
        {t(`driverPay.method.${trip.paymentMethod}`)} ·{' '}
        {t('offers.fare', { amount: formatTaka(trip.fare.total, language) })}
      </Text>

      <View style={styles.buttons}>
        <View style={styles.rejectButton}>
          <Button
            label={t('offers.reject')}
            variant="secondary"
            onPress={onReject}
            disabled={busy}
          />
        </View>
        <View style={styles.acceptButton}>
          <Button
            label={t('offers.accept')}
            onPress={onAccept}
            loading={accepting}
            disabled={busy}
          />
        </View>
      </View>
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
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  earnLabel: { color: colors.muted, fontSize: 13 },
  earnings: { color: colors.text, fontSize: 28, fontWeight: '700' },
  seconds: { color: colors.brandDark, fontSize: 20, fontWeight: '700' },
  secondsUrgent: { color: colors.danger },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  bar: { height: 6, backgroundColor: colors.brand },
  barUrgent: { backgroundColor: colors.danger },
  line: { color: colors.muted, fontSize: 15 },
  address: { color: colors.text, fontSize: 16 },
  buttons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  rejectButton: { flex: 1 },
  acceptButton: { flex: 2 },
  error: { color: colors.danger },
})

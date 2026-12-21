import {
  ApiError,
  Button,
  colors,
  formatTaka,
  newIdempotencyKey,
  spacing,
  tripKey,
} from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import type { Trip } from '@choloo/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { tripApi } from '../../shared/api'

/** What the driver must do about money at the end of the trip. */
export function DriverPayment({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const key = useRef(newIdempotencyKey())
  const language = i18n.language as Language
  // What the rider hands over; promo and credit are paid by Choloo, not the driver.
  const amount = formatTaka(trip.amountDuePoisha, language)
  const platformPays = trip.discountPoisha + trip.creditPoisha
  const paid =
    trip.payment && ['captured', 'partially_refunded', 'refunded'].includes(trip.payment.status)

  const cash = useMutation({
    mutationFn: () => tripApi.cashReceived(trip.id, key.current),
    onSettled: async () => {
      const fresh = await tripApi.get(trip.id).catch(() => null)
      if (fresh) queryClient.setQueryData(tripKey(trip.id), fresh)
    },
  })

  const subsidy =
    platformPays > 0 ? (
      <Text style={styles.note}>
        {t('driverPay.platformPays', { amount: formatTaka(platformPays, language) })}
      </Text>
    ) : null

  if (trip.status !== 'completed') {
    return (
      <View style={styles.box}>
        <Text style={styles.note}>{t(`driverPay.method.${trip.paymentMethod}`)}</Text>
        {subsidy}
      </View>
    )
  }
  if (trip.amountDuePoisha === 0) return <Text style={styles.big}>{t('driverPay.covered')}</Text>
  if (trip.paymentMethod === 'cash' || trip.payment?.method === 'cash') {
    return (
      <View style={styles.box}>
        <Text style={styles.big}>{t('driverPay.collectCash', { amount })}</Text>
        {subsidy}
      </View>
    )
  }
  if (paid) return <Text style={styles.big}>{t('driverPay.paidOnline', { amount })}</Text>
  return (
    <View style={styles.box}>
      <Text style={styles.note}>{t('driverPay.waitingOnline')}</Text>
      {cash.error && (
        <Text style={styles.error}>
          {cash.error instanceof ApiError ? cash.error.message : t('error.generic')}
        </Text>
      )}
      <Button
        label={t('driverPay.gotCash', { amount })}
        variant="secondary"
        onPress={() => cash.mutate()}
        loading={cash.isPending}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
  big: { color: colors.brandDark, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  note: { color: colors.muted, fontSize: 15, textAlign: 'center' },
  error: { color: colors.danger, textAlign: 'center' },
})

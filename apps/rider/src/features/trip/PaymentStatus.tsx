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
import * as WebBrowser from 'expo-web-browser'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { tripApi } from '../../shared/api'

const RETURN_URL = 'choloo-rider://payment'

/**
 * After a completed trip: shows whether it is paid; for bKash or card trips that are
 * not paid yet, opens the provider's page. The trip updates live once paid.
 */
export function PaymentStatus({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const attemptKey = useRef(newIdempotencyKey())
  // What is left after promo and credit.
  const amount = formatTaka(trip.amountDuePoisha, i18n.language as Language)
  const payment = trip.payment
  const paid = payment && ['captured', 'partially_refunded', 'refunded'].includes(payment.status)

  const pay = useMutation({
    mutationFn: async (method: 'bkash' | 'card') => {
      const started = await tripApi.startPayment(trip.id, method, attemptKey.current)
      await WebBrowser.openAuthSessionAsync(started.redirectUrl, RETURN_URL)
    },
    onSettled: async () => {
      attemptKey.current = newIdempotencyKey()
      const fresh = await tripApi.get(trip.id).catch(() => null)
      if (fresh) queryClient.setQueryData(tripKey(trip.id), fresh)
    },
  })

  if (trip.status !== 'completed') return null
  if (paid) {
    return (
      <Text style={styles.paid}>
        {t('pay.paidWith', {
          method: t(`pay.${payment.method}`),
          amount: formatTaka(payment.amountPoisha, i18n.language as Language),
        })}
        {payment.refundedPoisha > 0 &&
          ` · ${t('pay.refunded', { amount: formatTaka(payment.refundedPoisha, i18n.language as Language) })}`}
      </Text>
    )
  }
  if (trip.paymentMethod === 'cash')
    return <Text style={styles.note}>{t('pay.cashToDriver', { amount })}</Text>

  const method = trip.paymentMethod === 'card' ? 'card' : 'bkash'
  return (
    <View style={styles.box}>
      {payment?.status === 'failed' && <Text style={styles.error}>{t('pay.failedTryAgain')}</Text>}
      {pay.error && (
        <Text style={styles.error}>
          {pay.error instanceof ApiError && pay.error.status === 503
            ? t('pay.providerDown', { method: t(`pay.${method}`) })
            : pay.error instanceof ApiError
              ? pay.error.message
              : t('error.generic')}
        </Text>
      )}
      <Button
        label={t('pay.payNow', { method: t(`pay.${method}`), amount })}
        onPress={() => pay.mutate(method)}
        loading={pay.isPending}
      />
      <Text style={styles.note}>{t('pay.orCash')}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
  paid: { color: colors.brandDark, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  note: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  error: { color: colors.danger, textAlign: 'center' },
})

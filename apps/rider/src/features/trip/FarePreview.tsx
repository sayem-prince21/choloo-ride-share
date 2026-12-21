import { colors, formatTaka, radius, spacing } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import type { Place, TripQuote, VehicleType } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { tripApi } from '../../shared/api'

/** The fare for a ride not yet booked; refreshes when any choice changes. */
export function useFareQuote(
  pickup: Place | undefined,
  stops: Place[],
  destination: Place | undefined,
  vehicleType: VehicleType,
  promoCode: string | undefined,
) {
  return useQuery({
    queryKey: [
      'quote',
      pickup?.lat,
      pickup?.lng,
      stops.map((stop) => `${stop.lat},${stop.lng}`).join(';'),
      destination?.lat,
      destination?.lng,
      vehicleType,
      promoCode,
    ],
    queryFn: () =>
      tripApi.quote({
        pickup: pickup as Place,
        stops,
        dropoff: destination as Place,
        vehicleType,
        promoCode,
      }),
    enabled: pickup !== undefined && destination !== undefined,
  })
}

/** True when the quote says the promo code takes something off. */
export function promoWorks(quote: TripQuote | undefined): boolean {
  return Boolean(quote?.promo && 'discountPoisha' in quote.promo)
}

interface FarePreviewProps {
  quote: TripQuote | undefined
  /** The promo code the rider entered (sent with the booking only if it works). */
  promoCode: string | undefined
  onPromoCode: (code: string | undefined) => void
  useCredit: boolean
  onUseCredit: (use: boolean) => void
}

/** The fare before booking: promo code, credit, and what the rider will pay. */
export function FarePreview(props: FarePreviewProps) {
  const { quote: data, promoCode, onPromoCode, useCredit, onUseCredit } = props
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const [draft, setDraft] = useState('')
  if (!data) return null

  const promo = data.promo
  const discount = promo && 'discountPoisha' in promo ? promo.discountPoisha : 0
  const credit = useCredit ? Math.min(data.creditBalancePoisha, data.fare.total - discount) : 0
  const youPay = data.fare.total - discount - credit

  return (
    <View style={styles.card}>
      <Row label={t('quote.fare')} value={formatTaka(data.fare.total, language)} />
      {promo && 'discountPoisha' in promo && (
        <Row
          label={t('quote.promo', { code: promo.code })}
          value={`−${formatTaka(discount, language)}`}
          good
        />
      )}
      {data.creditBalancePoisha > 0 && (
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.label}>
              {t('quote.useCredit', { amount: formatTaka(data.creditBalancePoisha, language) })}
            </Text>
            <Text style={styles.small}>{t('quote.creditNote')}</Text>
          </View>
          <Switch value={useCredit} onValueChange={onUseCredit} />
        </View>
      )}
      <Row label={t('quote.youPay')} value={formatTaka(youPay, language)} strong />

      {promoCode && promo && 'problem' in promo ? (
        <View style={styles.row}>
          <Text style={[styles.small, styles.problem]}>{t(`promo.${promo.problem}`)}</Text>
          <Text style={styles.link} onPress={() => onPromoCode(undefined)}>
            {t('quote.remove')}
          </Text>
        </View>
      ) : promoCode ? (
        <Text style={styles.link} onPress={() => onPromoCode(undefined)}>
          {t('quote.remove')} {promoCode}
        </Text>
      ) : (
        <View style={styles.row}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={(text) =>
              setDraft(
                text
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
                  .slice(0, 20),
              )
            }
            placeholder={t('quote.promoPlaceholder')}
            placeholderTextColor={colors.muted}
            autoCapitalize="characters"
          />
          <Pressable
            onPress={() => draft.length >= 4 && onPromoCode(draft)}
            disabled={draft.length < 4}
            accessibilityRole="button"
            style={draft.length < 4 && styles.dim}
          >
            <Text style={styles.link}>{t('quote.apply')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

function Row({
  label,
  value,
  good,
  strong,
}: {
  label: string
  value: string
  good?: boolean
  strong?: boolean
}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.label, strong && styles.strong]}>{label}</Text>
      <Text style={[styles.value, good && styles.good, strong && styles.strong]}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  flex: { flex: 1 },
  label: { color: colors.text, fontSize: 14 },
  value: { color: colors.text, fontSize: 14 },
  strong: { fontSize: 16, fontWeight: '700' },
  good: { color: colors.brandDark, fontWeight: '600' },
  small: { color: colors.muted, fontSize: 12 },
  problem: { color: colors.danger, flex: 1 },
  link: { color: colors.brandDark, fontWeight: '600' },
  input: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
  },
  dim: { opacity: 0.4 },
})

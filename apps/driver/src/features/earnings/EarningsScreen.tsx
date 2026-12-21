import {
  ApiError,
  Button,
  TextField,
  colors,
  formatNumber,
  formatTaka,
  newIdempotencyKey,
  radius,
  spacing,
} from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { EARNINGS_RANGES, MIN_PAYOUT_POISHA } from '@choloo/types'
import type { DriverEarnings, EarningsRange } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { tripApi } from '../../shared/api'

/** What the driver earned, what they and Choloo owe each other, and payouts. */
export function EarningsScreen({ phone }: { phone: string }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const taka = (poisha: number) => formatTaka(poisha, language)
  const [range, setRange] = useState<EarningsRange>('today')
  const earnings = useQuery({
    queryKey: ['earnings', range],
    queryFn: () => tripApi.earnings(range),
  })
  const data = earnings.data

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.back} onPress={() => router.back()}>
        {t('common.back')}
      </Text>
      <Text style={styles.title}>{t('earn.title')}</Text>

      {data && <BalanceCard data={data} phone={phone} />}

      <View style={styles.tabs}>
        {EARNINGS_RANGES.map((r) => (
          <Pressable
            key={r}
            onPress={() => setRange(r)}
            style={[styles.tab, range === r && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: range === r }}
          >
            <Text style={[styles.tabText, range === r && styles.tabTextOn]}>
              {t(`earn.range.${r}`)}
            </Text>
          </Pressable>
        ))}
      </View>

      {data && (
        <>
          <View style={styles.card}>
            <Text style={styles.big}>{taka(data.earnedPoisha)}</Text>
            <Text style={styles.muted}>
              {t('earn.earned', { trips: formatNumber(data.trips, language) })}
            </Text>
            <Row label={t('earn.fares')} value={taka(data.faresPoisha)} />
            <Row label={t('earn.commission')} value={`−${taka(data.commissionPoisha)}`} />
            {data.bonusPoisha > 0 && (
              <Row label={t('earn.bonus')} value={`+${taka(data.bonusPoisha)}`} />
            )}
            <Row label={t('earn.cash')} value={taka(data.cashCollectedPoisha)} />
          </View>

          <Text style={styles.heading}>{t('earn.lastWeek')}</Text>
          <WeekBars data={data} />

          <Text style={styles.heading}>{t('earn.recent')}</Text>
          {data.recent.length === 0 && <Text style={styles.muted}>{t('earn.noRides')}</Text>}
          {data.recent.map((ride) => (
            <Row
              key={ride.tripId}
              label={new Date(ride.completedAt).toLocaleString(
                language === 'bn' ? 'bn-BD' : 'en-BD',
                {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZone: 'Asia/Dhaka',
                },
              )}
              value={`${taka(ride.earnedPoisha)} · ${t(`earn.method.${ride.paymentMethod}`)}`}
            />
          ))}

          {data.movements.length > 0 && <Text style={styles.heading}>{t('earn.movements')}</Text>}
          {data.movements.map((m) => (
            <Row
              key={m.id}
              label={`${t(`earn.kind.${m.kind}`)} · ${new Date(m.createdAt).toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-BD')}`}
              value={taka(m.amountPoisha)}
            />
          ))}
        </>
      )}
    </ScrollView>
  )
}

function BalanceCard({ data, phone }: { data: DriverEarnings; phone: string }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const queryClient = useQueryClient()
  const [bkash, setBkash] = useState(phone)
  const key = useRef(newIdempotencyKey())
  const payout = useMutation({
    mutationFn: () =>
      tripApi.requestPayout({ amountPoisha: data.balancePoisha, bkashNumber: bkash }, key.current),
    onSuccess: () => {
      key.current = newIdempotencyKey()
      void queryClient.invalidateQueries({ queryKey: ['earnings'] })
    },
  })
  const balance = data.balancePoisha

  return (
    <View style={[styles.card, balance < 0 && styles.owe]}>
      <Text style={styles.muted}>{balance < 0 ? t('earn.youOwe') : t('earn.weOwe')}</Text>
      <Text style={styles.big}>{formatTaka(Math.abs(balance), language)}</Text>
      {balance < 0 && <Text style={styles.muted}>{t('earn.oweHow')}</Text>}
      {data.pendingPayout && (
        <Text style={styles.good}>
          {t('earn.pending', { amount: formatTaka(data.pendingPayout.amountPoisha, language) })}
        </Text>
      )}
      {!data.pendingPayout && balance >= MIN_PAYOUT_POISHA && (
        <>
          <TextField
            label={t('earn.bkashNumber')}
            value={bkash}
            onChangeText={(text) => setBkash(text.replace(/\D/g, '').slice(0, 11))}
            keyboardType="phone-pad"
          />
          {payout.error && (
            <Text style={styles.error}>
              {payout.error instanceof ApiError ? payout.error.message : t('error.generic')}
            </Text>
          )}
          <Button
            label={t('earn.requestPayout', { amount: formatTaka(balance, language) })}
            onPress={() => payout.mutate()}
            loading={payout.isPending}
          />
        </>
      )}
      {!data.pendingPayout && balance > 0 && balance < MIN_PAYOUT_POISHA && (
        <Text style={styles.muted}>
          {t('earn.minPayout', { amount: formatTaka(MIN_PAYOUT_POISHA, language) })}
        </Text>
      )}
    </View>
  )
}

/** Simple bars for the last 7 days: no chart library, works on any phone. */
function WeekBars({ data }: { data: DriverEarnings }) {
  const { i18n } = useTranslation()
  const max = Math.max(1, ...data.days.map((d) => d.earnedPoisha))
  return (
    <View style={styles.bars}>
      {data.days.map((day) => (
        <View key={day.date} style={styles.barCol}>
          <View
            style={[styles.bar, { height: Math.max(2, Math.round((day.earnedPoisha / max) * 90)) }]}
          />
          <Text style={styles.barLabel}>
            {new Date(`${day.date}T12:00:00+06:00`).toLocaleDateString(
              i18n.language === 'bn' ? 'bn-BD' : 'en-BD',
              {
                weekday: 'narrow',
                timeZone: 'Asia/Dhaka',
              },
            )}
          </Text>
        </View>
      ))}
    </View>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, padding: spacing.lg },
  back: { color: colors.brandDark, fontSize: 16, fontWeight: '600' },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: spacing.sm },
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  owe: { borderColor: colors.danger },
  big: { color: colors.text, fontSize: 30, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14 },
  good: { color: colors.brandDark, fontWeight: '600' },
  error: { color: colors.danger },
  tabs: { flexDirection: 'row', gap: spacing.xs },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  tabText: { color: colors.text },
  tabTextOn: { color: '#ffffff', fontWeight: '700' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 4,
  },
  rowLabel: { color: colors.muted, fontSize: 14, flexShrink: 1 },
  rowValue: { color: colors.text, fontSize: 14, fontWeight: '600' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: spacing.xs },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  bar: { width: '70%', backgroundColor: colors.brand, borderRadius: 4 },
  barLabel: { color: colors.muted, fontSize: 11 },
})

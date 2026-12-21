import { FareBreakdownView, colors, formatTaka, radius, spacing } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import type { Trip } from '@choloo/types'
import { useInfiniteQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { tripApi } from '../../shared/api'
import { StarRating } from '../trip/StarRating'

const PAGE_SIZE = 20

export function HistoryScreen() {
  const { t, i18n } = useTranslation()
  const [openId, setOpenId] = useState<string>()

  const history = useInfiniteQuery({
    queryKey: ['history'],
    queryFn: ({ pageParam }) => tripApi.mine({ limit: PAGE_SIZE, before: pageParam }),
    initialPageParam: undefined as string | undefined,
    // The next page starts before the oldest trip we already have.
    getNextPageParam: (lastPage) =>
      lastPage.length === PAGE_SIZE ? lastPage.at(-1)?.requestedAt : undefined,
  })
  const trips = history.data?.pages.flat() ?? []
  const language = i18n.language as Language

  return (
    <View style={styles.container}>
      <Text style={styles.back} onPress={() => router.back()}>
        ← {t('common.back')}
      </Text>
      <Text style={styles.title}>{t('history.title')}</Text>

      {history.isPending ? (
        <ActivityIndicator color={colors.brand} size="large" />
      ) : (
        <FlatList
          data={trips}
          keyExtractor={(trip) => trip.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>{t('history.empty')}</Text>}
          onEndReached={() => history.hasNextPage && void history.fetchNextPage()}
          renderItem={({ item }) => (
            <TripRow
              trip={item}
              language={language}
              open={openId === item.id}
              onToggle={() => setOpenId(openId === item.id ? undefined : item.id)}
            />
          )}
        />
      )}
    </View>
  )
}

function TripRow({
  trip,
  language,
  open,
  onToggle,
}: {
  trip: Trip
  language: Language
  open: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const date = new Date(trip.requestedAt).toLocaleDateString(
    language === 'bn' ? 'bn-BD' : 'en-GB',
    {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    },
  )
  return (
    <Pressable style={styles.row} onPress={onToggle}>
      <View style={styles.rowTop}>
        <Text style={styles.date}>{date}</Text>
        <Text style={[styles.status, trip.status === 'cancelled' && styles.cancelled]}>
          {t(`trip.status.${trip.status}`)}
        </Text>
      </View>
      <Text style={styles.route} numberOfLines={open ? undefined : 1}>
        {trip.pickup.address} → {trip.dropoff.address}
      </Text>
      <Text style={styles.fare}>{formatTaka(trip.fare.total, language)}</Text>
      {open && (
        <View style={styles.details}>
          {trip.driver && (
            <Text style={styles.detail}>
              {trip.driver.name ?? t('trip.driver')} · {trip.driver.plateNumber}
            </Text>
          )}
          {trip.riderRating !== null && <StarRating value={trip.riderRating} size={20} />}
          <FareBreakdownView fare={trip.fare} />
          <Text
            style={styles.report}
            onPress={() => router.push({ pathname: '/support/new', params: { tripId: trip.id } })}
            accessibilityRole="link"
          >
            {t('help.reportTrip')}
          </Text>
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.md, gap: spacing.md, backgroundColor: colors.background },
  back: { color: colors.brandDark, fontSize: 16, fontWeight: '600' },
  report: { color: colors.brandDark, fontWeight: '600', marginTop: spacing.xs },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  list: { gap: spacing.sm },
  empty: { color: colors.muted, textAlign: 'center', marginTop: spacing.xl },
  row: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between' },
  date: { color: colors.muted, fontSize: 13 },
  status: { color: colors.brandDark, fontSize: 13, fontWeight: '600' },
  cancelled: { color: colors.danger },
  route: { color: colors.text, fontSize: 15 },
  fare: { color: colors.text, fontSize: 16, fontWeight: '700' },
  details: { gap: spacing.sm, marginTop: spacing.sm },
  detail: { color: colors.muted, fontSize: 14 },
})

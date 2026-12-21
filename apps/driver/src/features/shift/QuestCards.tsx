import {
  colors,
  formatNumber,
  formatTaka,
  radius,
  spacing,
  useRealtimeEvent,
} from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { REALTIME_EVENTS } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { realtime, tripApi } from '../../shared/api'

/** Bonus quests on the home screen: "3 / 10 rides → ৳200", refreshed after each ride. */
export function QuestCards() {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const quests = useQuery({ queryKey: ['quests'], queryFn: tripApi.quests })
  // Read the clock once per mount: "starts at" vs "until" only needs to be roughly right.
  const [now] = useState(() => Date.now())
  useRealtimeEvent(realtime, REALTIME_EVENTS.tripUpdated, () => void quests.refetch())
  if (!quests.data?.length) return null

  const time = (iso: string) =>
    new Date(iso).toLocaleString(language === 'bn' ? 'bn-BD' : 'en-BD', {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Dhaka',
    })

  return (
    <View style={styles.list}>
      <Text style={styles.heading}>{t('quest.title')}</Text>
      {quests.data.map((quest) => {
        const started = Date.parse(quest.startsAt) <= now
        const done = quest.rewardedAt !== null
        const share = Math.min(1, quest.rides / quest.targetRides)
        return (
          <View key={quest.id} style={[styles.card, done && styles.done]}>
            <View style={styles.top}>
              <Text style={styles.name}>{language === 'bn' ? quest.titleBn : quest.titleEn}</Text>
              <Text style={styles.reward}>{formatTaka(quest.rewardPoisha, language)}</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${Math.round(share * 100)}%` }]} />
            </View>
            <Text style={styles.muted}>
              {done
                ? t('quest.done')
                : t('quest.progress', {
                    rides: formatNumber(quest.rides, language),
                    target: formatNumber(quest.targetRides, language),
                  })}
              {' · '}
              {started
                ? t('quest.until', { time: time(quest.endsAt) })
                : t('quest.starts', { time: time(quest.startsAt) })}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm, alignSelf: 'stretch' },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700' },
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  done: { borderColor: colors.brand },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  name: { color: colors.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  reward: { color: colors.brandDark, fontSize: 16, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  bar: { height: 8, backgroundColor: colors.brand },
  muted: { color: colors.muted, fontSize: 13 },
})

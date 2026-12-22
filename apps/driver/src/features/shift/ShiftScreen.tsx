import { Button, colors, formatNumber, spacing, useRealtimeEvent } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { REALTIME_EVENTS } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { router } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { realtime, tripApi } from '../../shared/api'
import { useSession } from '../../shared/session'
import { OffersList } from '../trip/OffersList'
import { QuestCards } from './QuestCards'
import { isOnShift, startShift, stopLocationUpdates, stopShift } from './shift'

const SHIFT_QUERY_KEY = ['shift']

export function ShiftScreen() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const signOut = useSession((state) => state.signOut)

  const online = useQuery({ queryKey: SHIFT_QUERY_KEY, queryFn: isOnShift })
  const refresh = () => queryClient.invalidateQueries({ queryKey: SHIFT_QUERY_KEY })

  const goOnline = useMutation({
    mutationFn: () =>
      startShift({ title: t('shift.notificationTitle'), body: t('shift.notificationBody') }),
    onSettled: refresh,
  })
  const goOffline = useMutation({ mutationFn: stopShift, onSettled: refresh })
  const stats = useQuery({ queryKey: ['driver-stats'], queryFn: tripApi.myStats })

  // Three requests ran out in a row: the server took the driver offline.
  const [forcedOffline, setForcedOffline] = useState(false)
  useRealtimeEvent(realtime, REALTIME_EVENTS.forcedOffline, () => {
    setForcedOffline(true)
    void stopLocationUpdates().finally(refresh)
  })

  const isOnline = online.data === true
  const permissionDenied = goOnline.data === 'permission-denied'

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={[styles.dot, isOnline ? styles.dotOnline : styles.dotOffline]} />
      <Text style={styles.title}>{isOnline ? t('shift.online') : t('shift.offline')}</Text>
      <Text style={styles.hint}>{isOnline ? t('shift.onlineHint') : t('shift.offlineHint')}</Text>
      {permissionDenied && <Text style={styles.error}>{t('shift.needPermission')}</Text>}
      {goOnline.data === 'fake-gps' && <Text style={styles.error}>{t('shift.fakeGps')}</Text>}
      {goOnline.data === 'held' && <Text style={styles.error}>{t('shift.gpsHold')}</Text>}
      {forcedOffline && !isOnline && <Text style={styles.error}>{t('shift.forcedOffline')}</Text>}
      {stats.data?.acceptanceRate != null && (
        <Text style={styles.stats}>
          {t('shift.acceptance', {
            percent: formatNumber(
              Math.round(stats.data.acceptanceRate * 100),
              i18n.language as Language,
            ),
          })}
        </Text>
      )}

      {isOnline && <OffersList />}

      <Button
        label={isOnline ? t('shift.goOffline') : t('shift.goOnline')}
        onPress={() => {
          setForcedOffline(false)
          if (isOnline) goOffline.mutate()
          else goOnline.mutate()
        }}
        loading={online.isPending || goOnline.isPending || goOffline.isPending}
        variant={isOnline ? 'secondary' : 'primary'}
      />
      <QuestCards />
      <Button label={t('heat.title')} variant="secondary" onPress={() => router.push('/heatmap')} />
      <Button
        label={t('earn.title')}
        variant="secondary"
        onPress={() => router.push('/earnings')}
      />
      <Button label={t('help.title')} variant="secondary" onPress={() => router.push('/support')} />
      <Button
        label={t('contacts.title')}
        variant="secondary"
        onPress={() => router.push('/contacts')}
      />
      <Button
        label={t('common.signOut')}
        variant="secondary"
        onPress={async () => {
          if (isOnline) await stopShift().catch(() => undefined)
          await signOut()
        }}
      />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  dot: { width: 20, height: 20, borderRadius: 10, alignSelf: 'center' },
  dotOnline: { backgroundColor: colors.brand },
  dotOffline: { backgroundColor: colors.border },
  title: { fontSize: 26, fontWeight: '700', color: colors.text, textAlign: 'center' },
  hint: { fontSize: 16, color: colors.muted, textAlign: 'center', marginBottom: spacing.lg },
  error: { color: colors.danger, fontSize: 14, textAlign: 'center' },
  stats: { color: colors.muted, fontSize: 14, textAlign: 'center' },
})

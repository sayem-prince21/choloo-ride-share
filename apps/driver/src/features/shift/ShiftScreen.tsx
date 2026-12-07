import { Button, colors, spacing } from '@choloo/mobile-core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSession } from '../../shared/session'
import { OffersList } from '../trip/OffersList'
import { isOnShift, startShift, stopShift } from './shift'

const SHIFT_QUERY_KEY = ['shift']

export function ShiftScreen() {
  const { t } = useTranslation()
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

  const isOnline = online.data === true
  const permissionDenied = goOnline.data === 'permission-denied'

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={[styles.dot, isOnline ? styles.dotOnline : styles.dotOffline]} />
      <Text style={styles.title}>{isOnline ? t('shift.online') : t('shift.offline')}</Text>
      <Text style={styles.hint}>{isOnline ? t('shift.onlineHint') : t('shift.offlineHint')}</Text>
      {permissionDenied && <Text style={styles.error}>{t('shift.needPermission')}</Text>}

      {isOnline && <OffersList />}

      <Button
        label={isOnline ? t('shift.goOffline') : t('shift.goOnline')}
        onPress={() => (isOnline ? goOffline.mutate() : goOnline.mutate())}
        loading={online.isPending || goOnline.isPending || goOffline.isPending}
        variant={isOnline ? 'secondary' : 'primary'}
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
})

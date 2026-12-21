import { ApiError, Button, colors, spacing } from '@choloo/mobile-core'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { useSession } from '../../shared/session'
import { kycApi } from './kyc-api'

/** Shown to a number that isn't a driver yet. One number has one role. */
export function JoinAsDriverScreen() {
  const { t } = useTranslation()
  const refresh = useSession((state) => state.refresh)
  const signOut = useSession((state) => state.signOut)
  const join = useMutation({
    mutationFn: async () => {
      await kycApi.apply()
      // The new token carries the driver role.
      await refresh()
    },
  })

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('join.title')}</Text>
      <Text style={styles.body}>{t('join.body')}</Text>
      <Text style={styles.warning}>{t('join.oneRole')}</Text>
      {join.error && (
        <Text style={styles.error}>
          {join.error instanceof ApiError ? join.error.message : t('error.generic')}
        </Text>
      )}
      <Button label={t('join.start')} onPress={() => join.mutate()} loading={join.isPending} />
      <Button label={t('common.signOut')} variant="secondary" onPress={() => void signOut()} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  body: { color: colors.text, fontSize: 16, lineHeight: 24 },
  warning: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger },
})

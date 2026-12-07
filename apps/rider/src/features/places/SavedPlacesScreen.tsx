import { colors, radius, spacing } from '@choloo/mobile-core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { placesApi } from '../../shared/api'
import { savedLabel } from './DestinationSearch'

export function SavedPlacesScreen() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const saved = useQuery({ queryKey: ['saved-places'], queryFn: placesApi.listSaved })
  const remove = useMutation({
    mutationFn: placesApi.remove,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['saved-places'] }),
  })

  return (
    <View style={styles.container}>
      <Text style={styles.back} onPress={() => router.back()}>
        ← {t('common.back')}
      </Text>
      <Text style={styles.title}>{t('places.title')}</Text>
      {saved.isPending && <ActivityIndicator color={colors.brand} size="large" />}
      {saved.data?.length === 0 && <Text style={styles.empty}>{t('places.empty')}</Text>}
      {saved.data?.map((place) => (
        <View key={place.id} style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.label}>{savedLabel(place, t)}</Text>
            <Text style={styles.address} numberOfLines={2}>
              {place.place.address}
            </Text>
          </View>
          <Text style={styles.delete} onPress={() => remove.mutate(place.id)}>
            {t('places.remove')}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.md, gap: spacing.md, backgroundColor: colors.background },
  back: { color: colors.brandDark, fontSize: 16, fontWeight: '600' },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowText: { flex: 1 },
  label: { color: colors.text, fontSize: 16, fontWeight: '600' },
  address: { color: colors.muted, fontSize: 14 },
  delete: { color: colors.danger, fontWeight: '600' },
})

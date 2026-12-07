import { colors, radius, spacing } from '@choloo/mobile-core'
import type { DriverSummary } from '@choloo/types'
import { useTranslation } from 'react-i18next'
import { Image, StyleSheet, Text, View } from 'react-native'

/** Who is coming to pick the rider up, and in what. */
export function DriverCard({ driver }: { driver: DriverSummary }) {
  const { t } = useTranslation()
  const vehicle = [driver.vehicleColor, driver.vehicleModel].filter(Boolean).join(' ')
  const initial = (driver.name ?? '?').slice(0, 1)

  return (
    <View style={styles.card}>
      {driver.photoUrl ? (
        <Image source={{ uri: driver.photoUrl }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}>
          <Text style={styles.initial}>{initial}</Text>
        </View>
      )}
      <View style={styles.info}>
        <Text style={styles.name}>{driver.name ?? t('trip.driver')}</Text>
        <Text style={styles.detail}>
          {driver.rating !== null
            ? `★ ${driver.rating.toFixed(1)} (${driver.ratingCount})`
            : t('trip.newDriver')}
        </Text>
        {vehicle ? <Text style={styles.detail}>{vehicle}</Text> : null}
      </View>
      <Text style={styles.plate}>{driver.plateNumber}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  avatar: { width: 52, height: 52, borderRadius: 26 },
  avatarFallback: { backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  initial: { color: colors.surface, fontSize: 22, fontWeight: '700' },
  info: { flex: 1 },
  name: { color: colors.text, fontSize: 17, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 14 },
  plate: { color: colors.text, fontSize: 13, fontWeight: '600', maxWidth: 110, textAlign: 'right' },
})

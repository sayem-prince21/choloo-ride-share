import { Button, colors, formatNumber, radius, spacing } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import type { HeatCell } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import * as Location from 'expo-location'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import MapView, { Circle } from 'react-native-maps'
import { tripApi } from '../../shared/api'

const LEVEL_COLOURS: Record<HeatCell['level'], string> = {
  1: 'rgba(250, 204, 21, 0.30)',
  2: 'rgba(249, 115, 22, 0.40)',
  3: 'rgba(220, 38, 38, 0.45)',
}
/** The server refreshes the city once a minute; asking more often gains nothing. */
const REFRESH_MS = 60_000

/** Where riders are asking for rides now, near the driver. */
export function HeatmapScreen() {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const here = useQuery({
    queryKey: ['here'],
    queryFn: async () => {
      const last = await Location.getLastKnownPositionAsync({ maxAge: 120_000 })
      const position =
        last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }))
      return { lat: position.coords.latitude, lng: position.coords.longitude }
    },
  })
  const heatmap = useQuery({
    queryKey: ['heatmap', here.data?.lat.toFixed(3), here.data?.lng.toFixed(3)],
    queryFn: () => tripApi.heatmap(here.data!.lat, here.data!.lng),
    enabled: here.data !== undefined,
    refetchInterval: REFRESH_MS,
  })

  if (!here.data || !heatmap.data)
    return <ActivityIndicator style={styles.center} color={colors.brand} size="large" />
  const { cells, cellMeters, windowMinutes } = heatmap.data

  return (
    <View style={styles.screen}>
      <MapView
        style={styles.map}
        showsUserLocation
        initialRegion={{
          latitude: here.data.lat,
          longitude: here.data.lng,
          latitudeDelta: 0.08,
          longitudeDelta: 0.08,
        }}
      >
        {cells.map((cell) => (
          <Circle
            key={`${cell.lat},${cell.lng}`}
            center={{ latitude: cell.lat, longitude: cell.lng }}
            radius={cellMeters / 2}
            fillColor={LEVEL_COLOURS[cell.level]}
            strokeWidth={0}
          />
        ))}
      </MapView>
      <ScrollView contentContainerStyle={styles.panel}>
        <Text style={styles.back} onPress={() => router.back()}>
          {t('common.back')}
        </Text>
        <Text style={styles.title}>{t('heat.title')}</Text>
        <Text style={styles.muted}>
          {t('heat.note', { minutes: formatNumber(windowMinutes, language) })}
        </Text>
        {cells.length === 0 && <Text style={styles.muted}>{t('heat.empty')}</Text>}
        {cells.slice(0, 5).map((cell) => (
          <View key={`${cell.lat},${cell.lng}`} style={styles.row}>
            <View style={[styles.dot, { backgroundColor: LEVEL_COLOURS[cell.level] }]} />
            <Text style={styles.rowText}>
              {t(`heat.level.${cell.level}`)} ·{' '}
              {t('heat.away', {
                km: formatNumber(Math.round((cell.distanceMeters ?? 0) / 100) / 10, language),
              })}{' '}
              ·{' '}
              {t('heat.riders', { count: cell.requests, n: formatNumber(cell.requests, language) })}
            </Text>
            <Button label={t('heat.go')} variant="secondary" onPress={() => navigateTo(cell)} />
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

function navigateTo(cell: HeatCell): void {
  const target = `${cell.lat},${cell.lng}`
  const url =
    Platform.OS === 'ios'
      ? `maps:0,0?daddr=${target}`
      : `https://www.google.com/maps/dir/?api=1&destination=${target}&travelmode=driving`
  void Linking.openURL(url)
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1 },
  map: { flex: 1 },
  panel: { gap: spacing.sm, padding: spacing.md },
  back: { color: colors.brandDark, fontSize: 16, fontWeight: '600' },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  dot: { width: 16, height: 16, borderRadius: 8 },
  rowText: { flex: 1, color: colors.text, fontSize: 14 },
})

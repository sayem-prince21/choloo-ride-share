import type { FareBreakdown } from '@choloo/types'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { formatTaka } from '../format'
import type { Language } from '../i18n'
import { colors, spacing } from '../ui/theme'

/** Itemised fare. Lines that are zero (no surge, no top-up) are hidden. */
export function FareBreakdownView({ fare }: { fare: FareBreakdown }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language as Language
  const lines: [string, number][] = [
    [t('fare.base'), fare.baseFare],
    [t('fare.distance'), fare.distanceFare],
    [t('fare.time'), fare.timeFare],
    [t('fare.surge'), fare.surge],
    [t('fare.minimum'), fare.minimumFareAdjustment],
    [t('fare.rounding'), fare.rounding],
  ]

  return (
    <View style={styles.container}>
      {lines
        .filter(([, amount]) => amount > 0)
        .map(([label, amount]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{formatTaka(amount, language)}</Text>
          </View>
        ))}
      <View style={[styles.row, styles.totalRow]}>
        <Text style={styles.total}>{t('fare.total')}</Text>
        <Text style={styles.total}>{formatTaka(fare.total, language)}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { color: colors.muted, fontSize: 15 },
  value: { color: colors.text, fontSize: 15 },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
  },
  total: { color: colors.text, fontSize: 17, fontWeight: '700' },
})

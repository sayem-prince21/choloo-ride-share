import { colors, radius, spacing } from '@choloo/mobile-core'
import { AVAILABLE_PAYMENT_METHODS } from '@choloo/types'
import type { PaymentMethod } from '@choloo/types'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'

/** Cash, bKash or card. Online payments are made after the ride. */
export function PaymentPicker({
  value,
  onChange,
}: {
  value: PaymentMethod
  onChange: (method: PaymentMethod) => void
}) {
  const { t } = useTranslation()
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {AVAILABLE_PAYMENT_METHODS.map((method) => {
        const selected = method === value
        return (
          <Pressable
            key={method}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(method)}
            style={[styles.option, selected && styles.selected]}
          >
            <Text style={[styles.label, selected && styles.selectedLabel]}>
              {t(`pay.${method}`)}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  option: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.brand, backgroundColor: '#ecfdf5' },
  label: { color: colors.text, fontSize: 14 },
  selectedLabel: { color: colors.brandDark, fontWeight: '700' },
})

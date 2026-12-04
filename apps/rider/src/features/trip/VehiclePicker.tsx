import { colors, radius, spacing } from '@choloo/mobile-core'
import { VEHICLE_TYPES } from '@choloo/types'
import type { VehicleType } from '@choloo/types'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'

interface VehiclePickerProps {
  value: VehicleType
  onChange: (vehicleType: VehicleType) => void
}

export function VehiclePicker({ value, onChange }: VehiclePickerProps) {
  const { t } = useTranslation()
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {VEHICLE_TYPES.map((vehicleType) => {
        const selected = vehicleType === value
        return (
          <Pressable
            key={vehicleType}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(vehicleType)}
            style={[styles.option, selected && styles.selected]}
          >
            <Text style={[styles.label, selected && styles.selectedLabel]}>
              {t(`vehicle.${vehicleType}`)}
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
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.brand, backgroundColor: '#ecfdf5' },
  label: { color: colors.text, fontSize: 15 },
  selectedLabel: { color: colors.brandDark, fontWeight: '600' },
})

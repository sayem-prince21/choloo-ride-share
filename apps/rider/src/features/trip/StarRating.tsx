import { colors, spacing } from '@choloo/mobile-core'
import { Pressable, StyleSheet, Text, View } from 'react-native'

interface StarRatingProps {
  value: number
  onChange?: (value: number) => void
  size?: number
}

/** Five tappable stars. Read-only when `onChange` is not given. */
export function StarRating({ value, onChange, size = 36 }: StarRatingProps) {
  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Pressable
          key={star}
          disabled={!onChange}
          onPress={() => onChange?.(star)}
          accessibilityRole="button"
          accessibilityLabel={`${star}`}
          hitSlop={6}
        >
          <Text style={{ fontSize: size, color: star <= value ? '#f59e0b' : colors.border }}>
            ★
          </Text>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs },
})

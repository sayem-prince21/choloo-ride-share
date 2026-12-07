import { ApiError, Button, colors, spacing } from '@choloo/mobile-core'
import type { Trip } from '@choloo/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { tripApi } from '../../shared/api'
import { StarRating } from './StarRating'

/** Shown after a completed trip until the rider rates it or skips. */
export function RatingForm({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [score, setScore] = useState(0)
  const [comment, setComment] = useState('')

  const rate = useMutation({
    mutationFn: () =>
      tripApi.rate(trip.id, { score, ...(comment.trim() && { comment: comment.trim() }) }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['trip', updated.id], updated)
      onDone()
    },
  })

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('rating.title', { name: trip.driver?.name ?? '' })}</Text>
      <StarRating value={score} onChange={setScore} />
      <TextInput
        style={styles.comment}
        value={comment}
        onChangeText={setComment}
        placeholder={t('rating.commentPlaceholder')}
        placeholderTextColor={colors.muted}
        maxLength={500}
        multiline
      />
      {rate.error && (
        <Text style={styles.error}>
          {rate.error instanceof ApiError ? rate.error.message : t('error.generic')}
        </Text>
      )}
      <Button
        label={t('rating.submit')}
        onPress={() => rate.mutate()}
        disabled={score === 0}
        loading={rate.isPending}
      />
      <Button label={t('rating.skip')} onPress={onDone} variant="secondary" />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  title: { color: colors.text, fontSize: 18, fontWeight: '600', textAlign: 'center' },
  comment: {
    minHeight: 64,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: spacing.md,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
  },
  error: { color: colors.danger },
})

import { colors, radius, spacing } from '@choloo/mobile-core'
import type { Coordinates, Place, SavedPlace } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { placesApi } from '../../shared/api'
import { useDebounced } from './useDebounced'

interface DestinationSearchProps {
  near: Coordinates
  onPick: (place: Place) => void
}

/** A search box with suggestions; saved Home / Work show up as one-tap shortcuts. */
export function DestinationSearch({ near, onPick }: DestinationSearchProps) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const query = useDebounced(text.trim(), 350)

  const saved = useQuery({ queryKey: ['saved-places'], queryFn: placesApi.listSaved })
  const results = useQuery({
    queryKey: ['places', query],
    queryFn: () => placesApi.search(query, near),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
  })

  function pick(place: Place) {
    setText(place.address)
    onPick(place)
  }

  const showSuggestions = query.length >= 2 && text.trim() === query
  return (
    <View style={styles.container}>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder={t('search.placeholder')}
        placeholderTextColor={colors.muted}
        accessibilityLabel={t('search.placeholder')}
        returnKeyType="search"
      />

      {text.length === 0 && (saved.data?.length ?? 0) > 0 && (
        <View style={styles.chips}>
          {saved.data?.map((place) => (
            <Pressable key={place.id} style={styles.chip} onPress={() => pick(place.place)}>
              <Text style={styles.chipText}>{savedLabel(place, t)}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {showSuggestions && (
        <View style={styles.list}>
          {results.isPending && <Text style={styles.hint}>{t('common.wait')}</Text>}
          {results.data?.length === 0 && <Text style={styles.hint}>{t('search.empty')}</Text>}
          {results.data?.map((place) => (
            <Pressable
              key={`${place.lat},${place.lng},${place.address}`}
              style={styles.row}
              onPress={() => pick(place)}
            >
              <Text style={styles.rowText} numberOfLines={2}>
                {place.address}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  )
}

export function savedLabel(place: SavedPlace, t: (key: string) => string): string {
  if (place.label === 'other') return place.name ?? place.place.address
  return t(`places.${place.label}`)
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipText: { color: colors.text, fontSize: 14 },
  list: { maxHeight: 180, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  row: { padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.background },
  rowText: { color: colors.text, fontSize: 15 },
  hint: { padding: spacing.md, color: colors.muted },
})

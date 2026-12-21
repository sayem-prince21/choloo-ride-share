import { AddTrustedContactSchema, MAX_TRUSTED_CONTACTS } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { ApiError } from '../api/http'
import type { TripApi } from '../trip/trip-api'
import { Button } from '../ui/Button'
import { TextField } from '../ui/TextField'
import { colors, radius, spacing } from '../ui/theme'

const CONTACTS_KEY = ['trusted-contacts']

/** Up to five people who get a live link by SMS on SOS or when a ride is shared. */
export function TrustedContactsScreen({ api }: { api: TripApi }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState<string>()

  const contacts = useQuery({ queryKey: CONTACTS_KEY, queryFn: api.contacts })
  const refresh = () => queryClient.invalidateQueries({ queryKey: CONTACTS_KEY })
  const add = useMutation({
    mutationFn: api.addContact,
    onSuccess: () => {
      setName('')
      setPhone('')
      void refresh()
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t('error.generic')),
  })
  const remove = useMutation({ mutationFn: api.removeContact, onSettled: refresh })

  const list = contacts.data ?? []
  const full = list.length >= MAX_TRUSTED_CONTACTS

  const submit = () => {
    const parsed = AddTrustedContactSchema.safeParse({ name, phone })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('error.generic'))
      return
    }
    setError(undefined)
    add.mutate(parsed.data)
  }

  return (
    <FlatList
      contentContainerStyle={styles.container}
      data={list}
      keyExtractor={(contact) => contact.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.title}>{t('contacts.title')}</Text>
          <Text style={styles.hint}>{t('contacts.hint')}</Text>
          {!contacts.isPending && list.length === 0 && (
            <Text style={styles.hint}>{t('contacts.empty')}</Text>
          )}
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.phone}>{item.phone}</Text>
          </View>
          <Pressable
            onPress={() => remove.mutate(item.id)}
            disabled={remove.isPending}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={styles.remove}>{t('contacts.remove')}</Text>
          </Pressable>
        </View>
      )}
      ListFooterComponent={
        full ? (
          <Text style={styles.hint}>{t('contacts.full')}</Text>
        ) : (
          <View style={styles.form}>
            <TextField
              label={t('contacts.name')}
              value={name}
              onChangeText={setName}
              maxLength={60}
            />
            <TextField
              label={t('contacts.phone')}
              value={phone}
              onChangeText={(text) => setPhone(text.replace(/\D/g, '').slice(0, 11))}
              keyboardType="phone-pad"
              placeholder="01XXXXXXXXX"
              textContentType="telephoneNumber"
            />
            {error && <Text style={styles.error}>{error}</Text>}
            <Button label={t('contacts.add')} onPress={submit} loading={add.isPending} />
          </View>
        )
      }
    />
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, padding: spacing.lg },
  header: { gap: spacing.xs, marginBottom: spacing.sm },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowText: { flex: 1 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  phone: { color: colors.muted },
  remove: { color: colors.danger, fontWeight: '600' },
  form: { gap: spacing.sm, marginTop: spacing.md },
  error: { color: colors.danger },
})

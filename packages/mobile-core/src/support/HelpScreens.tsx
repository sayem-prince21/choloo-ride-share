import {
  CreateTicketSchema,
  REALTIME_EVENTS,
  TICKET_CATEGORIES_FOR,
  TRIP_TICKET_CATEGORIES,
} from '@choloo/types'
import type { Ticket, TicketCategory } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { ApiError } from '../api/http'
import type { RealtimeClient } from '../realtime/client'
import { useRealtimeEvent } from '../realtime/useRealtimeEvent'
import { newIdempotencyKey } from '../trip/trip-api'
import type { TripApi } from '../trip/trip-api'
import { Button } from '../ui/Button'
import { TextField } from '../ui/TextField'
import { colors, radius, spacing } from '../ui/theme'

type Side = 'rider' | 'driver'
const TICKETS_KEY = ['tickets']
const ticketKey = (id: string) => ['tickets', id]

const formatDate = (iso: string, language: string) =>
  new Date(iso).toLocaleString(language === 'bn' ? 'bn-BD' : 'en-BD', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

/** The user's tickets, newest activity first, and a button to report a new problem. */
export function HelpHome({
  api,
  realtime,
  onOpen,
  onNew,
}: {
  api: TripApi
  realtime: RealtimeClient
  onOpen: (id: string) => void
  onNew: () => void
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const tickets = useQuery({ queryKey: TICKETS_KEY, queryFn: api.tickets })
  useRealtimeEvent(realtime, REALTIME_EVENTS.ticketUpdated, () => {
    void queryClient.invalidateQueries({ queryKey: TICKETS_KEY })
  })

  return (
    <FlatList
      contentContainerStyle={styles.container}
      data={tickets.data ?? []}
      keyExtractor={(ticket) => ticket.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.title}>{t('help.title')}</Text>
          <Button label={t('help.new')} onPress={onNew} />
          {tickets.data?.length === 0 && <Text style={styles.muted}>{t('help.empty')}</Text>}
        </View>
      }
      renderItem={({ item }) => (
        <Pressable style={styles.card} onPress={() => onOpen(item.id)} accessibilityRole="button">
          <View style={styles.cardTop}>
            <Text style={styles.cardTitle}>{t(`help.cat.${item.category}`)}</Text>
            <StatusChip ticket={item} />
          </View>
          <Text style={styles.muted} numberOfLines={2}>
            {item.description}
          </Text>
          <Text style={styles.small}>
            {item.code} · {formatDate(item.updatedAt, i18n.language)}
          </Text>
        </Pressable>
      )}
    />
  )
}

/** Report a problem. With `tripId` (from ride history) the ride-related kinds are offered. */
export function NewTicketForm({
  api,
  side,
  tripId,
  onCreated,
}: {
  api: TripApi
  side: Side
  tripId?: string
  onCreated: (ticket: Ticket) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const options = (TICKET_CATEGORIES_FOR[side] as readonly TicketCategory[]).filter(
    (category) => tripId || !TRIP_TICKET_CATEGORIES.includes(category),
  )
  const [category, setCategory] = useState<TicketCategory>()
  const [description, setDescription] = useState('')
  const [item, setItem] = useState('')
  const [error, setError] = useState<string>()
  // One key per form: a retry after a timeout can't open the same ticket twice.
  const [key] = useState(newIdempotencyKey)

  const create = useMutation({
    mutationFn: () => {
      const parsed = CreateTicketSchema.safeParse({
        tripId,
        category,
        description,
        itemDescription: category === 'lost_item' ? item : undefined,
      })
      if (!parsed.success) throw new Error(t('help.tooShort'))
      return api.createTicket(parsed.data, key)
    },
    onSuccess: (ticket) => {
      void queryClient.invalidateQueries({ queryKey: TICKETS_KEY })
      onCreated(ticket)
    },
    onError: (err) =>
      setError(err instanceof ApiError || err instanceof Error ? err.message : t('error.generic')),
  })

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>{tripId ? t('help.reportTrip') : t('help.new')}</Text>
      <Text style={styles.label}>{t('help.category')}</Text>
      <View style={styles.chips}>
        {options.map((option) => (
          <Pressable
            key={option}
            onPress={() => {
              setCategory(option)
              setError(undefined)
            }}
            style={[styles.chip, category === option && styles.chipOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: category === option }}
          >
            <Text style={[styles.chipText, category === option && styles.chipTextOn]}>
              {t(`help.cat.${option}`)}
            </Text>
          </Pressable>
        ))}
      </View>
      {category === 'safety' && <Text style={styles.warning}>{t('help.safetyNote')}</Text>}
      {category === 'lost_item' && (
        <TextField label={t('help.item')} value={item} onChangeText={setItem} maxLength={200} />
      )}
      {category && (
        <>
          <Text style={styles.label}>{t('help.description')}</Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={2000}
            textAlignVertical="top"
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Button
            label={t('help.submit')}
            onPress={() => create.mutate()}
            loading={create.isPending}
          />
        </>
      )}
    </ScrollView>
  )
}

/** One ticket: what was reported, the conversation with support, and a reply box. */
export function TicketThread({
  api,
  realtime,
  ticketId,
}: {
  api: TripApi
  realtime: RealtimeClient
  ticketId: string
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState('')
  const [key, setKey] = useState(newIdempotencyKey)
  const ticket = useQuery({ queryKey: ticketKey(ticketId), queryFn: () => api.ticket(ticketId) })
  useRealtimeEvent<{ ticketId: string }>(realtime, REALTIME_EVENTS.ticketUpdated, (event) => {
    if (event.ticketId === ticketId) void ticket.refetch()
  })
  const reply = useMutation({
    mutationFn: () => api.replyTicket(ticketId, draft.trim(), key),
    onSuccess: (updated) => {
      queryClient.setQueryData(ticketKey(ticketId), updated)
      void queryClient.invalidateQueries({ queryKey: TICKETS_KEY })
      setDraft('')
      setKey(newIdempotencyKey())
    },
  })

  if (!ticket.data) return null
  const data = ticket.data
  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.cardTop}>
        <Text style={styles.title}>{t(`help.cat.${data.category}`)}</Text>
        <StatusChip ticket={data} />
      </View>
      <Text style={styles.small}>
        {data.code} · {formatDate(data.createdAt, i18n.language)}
      </Text>
      {data.trip && (
        <Text style={styles.muted}>
          {data.trip.pickup} → {data.trip.dropoff}
        </Text>
      )}
      <View style={[styles.bubble, styles.mine]}>
        {data.itemDescription && <Text style={styles.mineText}>{data.itemDescription}</Text>}
        <Text style={styles.mineText}>{data.description}</Text>
      </View>
      {data.messages.map((message) =>
        message.author === 'system' ? (
          <Text key={message.id} style={styles.system}>
            {message.body}
          </Text>
        ) : (
          <View
            key={message.id}
            style={[styles.bubble, message.author === 'user' ? styles.mine : styles.theirs]}
          >
            <Text style={styles.small}>
              {message.author === 'user' ? t('help.you') : t('help.support')} ·{' '}
              {formatDate(message.createdAt, i18n.language)}
            </Text>
            <Text style={message.author === 'user' ? styles.mineText : styles.theirsText}>
              {message.body}
            </Text>
          </View>
        ),
      )}
      {data.status === 'closed' ? (
        <Text style={styles.muted}>{t('help.closedNote')}</Text>
      ) : (
        <View style={styles.replyRow}>
          <TextInput
            style={[styles.input, styles.replyInput]}
            value={draft}
            onChangeText={setDraft}
            placeholder={t('help.reply')}
            placeholderTextColor={colors.muted}
            multiline
            maxLength={2000}
          />
          <Button
            label={t('help.send')}
            onPress={() => reply.mutate()}
            loading={reply.isPending}
            disabled={!draft.trim()}
          />
        </View>
      )}
      {reply.error && (
        <Text style={styles.error}>
          {reply.error instanceof ApiError ? reply.error.message : t('error.generic')}
        </Text>
      )}
    </ScrollView>
  )
}

function StatusChip({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation()
  const done = ticket.status === 'resolved' || ticket.status === 'closed'
  const needsYou = ticket.status === 'waiting_on_user'
  return (
    <Text style={[styles.status, needsYou && styles.statusYou, done && styles.statusDone]}>
      {t(`help.status.${ticket.status}`)}
    </Text>
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, padding: spacing.lg },
  header: { gap: spacing.md, marginBottom: spacing.sm },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', flexShrink: 1 },
  label: { color: colors.text, fontSize: 15, fontWeight: '600', marginTop: spacing.sm },
  muted: { color: colors.muted, fontSize: 14 },
  small: { color: colors.muted, fontSize: 12 },
  warning: { color: colors.danger, fontWeight: '600' },
  error: { color: colors.danger },
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  status: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.brandDark,
    backgroundColor: '#ecfdf5',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  statusYou: { color: '#92400e', backgroundColor: '#fef3c7' },
  statusDone: { color: colors.muted, backgroundColor: '#f1f5f9' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { borderColor: colors.brand, backgroundColor: colors.brand },
  chipText: { color: colors.text },
  chipTextOn: { color: '#ffffff', fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    color: colors.text,
    fontSize: 16,
    backgroundColor: colors.surface,
  },
  multiline: { minHeight: 120 },
  bubble: { padding: spacing.md, borderRadius: radius.md, gap: 4, maxWidth: '90%' },
  mine: { alignSelf: 'flex-end', backgroundColor: '#ecfdf5' },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mineText: { color: colors.text, fontSize: 15 },
  theirsText: { color: colors.text, fontSize: 15 },
  system: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  replyRow: { gap: spacing.sm, marginTop: spacing.sm },
  replyInput: { minHeight: 60 },
})

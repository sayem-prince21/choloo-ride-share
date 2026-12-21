import { CHAT_MESSAGE_MAX, CHAT_OPEN_STATUSES, REALTIME_EVENTS } from '@choloo/types'
import type { MessagesRead, Trip, TripMessage } from '@choloo/types'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import type { RealtimeClient } from '../realtime/client'
import { useRealtimeEvent } from '../realtime/useRealtimeEvent'
import { newIdempotencyKey } from '../trip/trip-api'
import type { TripApi } from '../trip/trip-api'
import { Button } from '../ui/Button'
import { colors, radius, spacing } from '../ui/theme'

type Side = 'rider' | 'driver'
const QUICK_REPLIES = [1, 2, 3, 4] as const
const messagesKey = (tripId: string) => ['trip-messages', tripId] as const

/** A message typed on this phone that the server hasn't confirmed yet. */
interface Outgoing {
  key: string
  body: string
  failed: boolean
}

interface TripChatProps {
  trip: Trip
  /** Who is using this app. */
  me: Side
  api: TripApi
  realtime: RealtimeClient
}

/**
 * "Message" button with an unread count, opening the trip chat. Used by both apps.
 * Messages arrive live; sends survive a weak network (each keeps one Idempotency-Key
 * across retries, so a resend never doubles up).
 */
export function TripChat({ trip, me, api, realtime }: TripChatProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [outgoing, setOutgoing] = useState<Outgoing[]>([])
  const list = useRef<FlatList<TripMessage | Outgoing>>(null)

  const canWrite = (CHAT_OPEN_STATUSES as readonly string[]).includes(trip.status)
  const key = messagesKey(trip.id)
  const messages = useQuery({
    queryKey: key,
    queryFn: () => api.messages(trip.id),
    enabled: trip.driver !== null,
  })
  const all = messages.data ?? []
  const unread = all.filter((m) => m.senderRole !== me && m.readAt === null).length

  const addMessage = (message: TripMessage) =>
    queryClient.setQueryData<TripMessage[]>(key, (old = []) =>
      old.some((m) => m.id === message.id) ? old : [...old, message],
    )
  useRealtimeEvent<TripMessage>(realtime, REALTIME_EVENTS.tripMessage, (message) => {
    if (message.tripId === trip.id) addMessage(message)
  })
  useRealtimeEvent<MessagesRead>(realtime, REALTIME_EVENTS.messagesRead, (event) => {
    if (event.tripId !== trip.id) return
    queryClient.setQueryData<TripMessage[]>(key, (old = []) =>
      old.map((m) => (m.senderRole === me && !m.readAt ? { ...m, readAt: event.readAt } : m)),
    )
  })

  // While the chat is open, whatever the other person sends counts as read.
  useEffect(() => {
    if (!open || unread === 0) return
    queryClient.setQueryData<TripMessage[]>(key, (old = []) =>
      old.map((m) =>
        m.senderRole !== me && !m.readAt ? { ...m, readAt: new Date().toISOString() } : m,
      ),
    )
    void api.markRead(trip.id).catch(() => undefined)
  }, [open, unread, api, trip.id, me, queryClient, key])

  const deliver = async (item: Outgoing) => {
    setOutgoing((items) => items.map((o) => (o.key === item.key ? { ...o, failed: false } : o)))
    try {
      addMessage(await api.sendMessage(trip.id, item.body, item.key))
      setOutgoing((items) => items.filter((o) => o.key !== item.key))
    } catch {
      setOutgoing((items) => items.map((o) => (o.key === item.key ? { ...o, failed: true } : o)))
    }
  }
  const send = (body: string) => {
    const text = body.trim()
    if (!text) return
    const item = { key: newIdempotencyKey(), body: text, failed: false }
    setOutgoing((items) => [...items, item])
    setDraft('')
    void deliver(item)
  }

  if (!trip.driver) return null
  const rows: (TripMessage | Outgoing)[] = [...all, ...outgoing]

  return (
    <>
      <Button
        label={unread > 0 ? t('chat.openUnread', { count: unread }) : t('chat.open')}
        variant="secondary"
        onPress={() => setOpen(true)}
      />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView
          style={styles.screen}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <Text style={styles.title}>
              {t(me === 'rider' ? 'chat.titleDriver' : 'chat.titleRider')}
            </Text>
            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" hitSlop={12}>
              <Text style={styles.close}>{t('chat.close')}</Text>
            </Pressable>
          </View>
          <Text style={styles.safety}>{t('chat.safety')}</Text>

          <FlatList
            ref={list}
            data={rows}
            keyExtractor={(row) => ('id' in row ? row.id : row.key)}
            contentContainerStyle={styles.list}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
            ListEmptyComponent={<Text style={styles.empty}>{t('chat.empty')}</Text>}
            renderItem={({ item }) => (
              <Bubble
                item={item}
                mine={!('id' in item) || item.senderRole === me}
                onRetry={deliver}
              />
            )}
          />

          {canWrite ? (
            <View style={styles.composer}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.quick}
              >
                {QUICK_REPLIES.map((n) => {
                  const text = t(`chat.quick.${me}.${n}`)
                  return (
                    <Pressable
                      key={n}
                      style={styles.chip}
                      onPress={() => send(text)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.chipText}>{text}</Text>
                    </Pressable>
                  )
                })}
              </ScrollView>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={t('chat.placeholder')}
                  placeholderTextColor={colors.muted}
                  maxLength={CHAT_MESSAGE_MAX}
                  multiline
                />
                <Pressable
                  style={[styles.send, !draft.trim() && styles.sendDisabled]}
                  onPress={() => send(draft)}
                  disabled={!draft.trim()}
                  accessibilityRole="button"
                >
                  <Text style={styles.sendText}>{t('chat.send')}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Text style={styles.closed}>{t('chat.closed')}</Text>
          )}
        </KeyboardAvoidingView>
      </Modal>
    </>
  )
}

function Bubble({
  item,
  mine,
  onRetry,
}: {
  item: TripMessage | Outgoing
  mine: boolean
  onRetry: (item: Outgoing) => void
}) {
  const { t, i18n } = useTranslation()
  const pending = !('id' in item)
  const note = pending
    ? t(item.failed ? 'chat.failed' : 'chat.sending')
    : `${new Date(item.createdAt).toLocaleTimeString(i18n.language === 'bn' ? 'bn-BD' : 'en-BD', {
        hour: 'numeric',
        minute: '2-digit',
      })}${mine && item.readAt ? ` · ${t('chat.read')}` : ''}`
  return (
    <Pressable
      disabled={!pending || !item.failed}
      onPress={() => pending && onRetry(item)}
      style={[styles.bubble, mine ? styles.mine : styles.theirs]}
    >
      <Text style={mine ? styles.mineText : styles.theirsText}>{item.body}</Text>
      <Text style={[styles.note, pending && item.failed && styles.failed]}>{note}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingTop: spacing.xl },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  close: { color: colors.brandDark, fontSize: 16, fontWeight: '600' },
  safety: {
    color: colors.muted,
    fontSize: 12,
    paddingHorizontal: spacing.md,
    marginTop: spacing.xs,
  },
  list: { padding: spacing.md, gap: spacing.sm, flexGrow: 1 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: spacing.xl },
  bubble: { maxWidth: '80%', padding: spacing.sm, borderRadius: radius.md, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.brand },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mineText: { color: '#ffffff', fontSize: 16 },
  theirsText: { color: colors.text, fontSize: 16 },
  note: { color: colors.muted, fontSize: 11, alignSelf: 'flex-end' },
  failed: { color: colors.danger },
  composer: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  quick: { gap: spacing.xs, padding: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.brand,
  },
  chipText: { color: colors.brandDark, fontSize: 14 },
  inputRow: { flexDirection: 'row', gap: spacing.sm, padding: spacing.sm, alignItems: 'flex-end' },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 16,
  },
  send: {
    height: 44,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.brand,
  },
  sendDisabled: { opacity: 0.4 },
  sendText: { color: '#ffffff', fontWeight: '700' },
  closed: { color: colors.muted, textAlign: 'center', padding: spacing.md },
})

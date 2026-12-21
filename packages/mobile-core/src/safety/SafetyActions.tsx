import { EMERGENCY_NUMBER } from '@choloo/types'
import type { Coordinates, SosReceipt, Trip } from '@choloo/types'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import { newIdempotencyKey } from '../trip/trip-api'
import type { TripApi } from '../trip/trip-api'
import { colors, radius, spacing } from '../ui/theme'

const SOS_STATUSES: Trip['status'][] = ['accepted', 'driver_arrived', 'in_progress', 'completed']
const SHARE_STATUSES: Trip['status'][] = ['requested', 'accepted', 'driver_arrived', 'in_progress']

interface SafetyActionsProps {
  trip: Trip
  api: TripApi
  /** Best current position, or null if GPS is off or slow. SOS never waits long for it. */
  getLocation: () => Promise<Coordinates | null>
}

/** SOS and "share ride", on the trip screen of both apps. */
export function SafetyActions({ trip, api, getLocation }: SafetyActionsProps) {
  const { t } = useTranslation()
  const [receipt, setReceipt] = useState<SosReceipt>()
  const [notice, setNotice] = useState<string>()
  const [busy, setBusy] = useState(false)
  // One key per SOS screen: retries after a network error can't open a second alert.
  const [sosKey] = useState(newIdempotencyKey)

  const canSos = SOS_STATUSES.includes(trip.status)
  const canShare = SHARE_STATUSES.includes(trip.status)
  if (!canSos && !canShare) return null

  const call999 = () => void Linking.openURL(`tel:${EMERGENCY_NUMBER}`)

  const alertSupport = async () => {
    setBusy(true)
    try {
      const location = await getLocation().catch(() => null)
      setReceipt(await api.sos(trip.id, location ?? {}, sosKey))
    } catch {
      Alert.alert(t('safety.sosTitle'), t('safety.sosFailed'), [
        { text: t('safety.call999'), onPress: call999, style: 'destructive' },
        { text: t('safety.cancel'), style: 'cancel' },
      ])
    } finally {
      setBusy(false)
    }
  }

  const askSos = () =>
    Alert.alert(t('safety.sosTitle'), t('safety.sosBody'), [
      { text: t('safety.call999'), onPress: call999, style: 'destructive' },
      { text: t('safety.alertSupport'), onPress: () => void alertSupport() },
      { text: t('safety.cancel'), style: 'cancel' },
    ])

  const share = async (notifyContacts: boolean) => {
    setBusy(true)
    try {
      const link = await api.share(trip.id, notifyContacts)
      if (notifyContacts) setNotice(t('safety.shareSent', { count: link.contactsNotified }))
      else await Share.share({ message: t('safety.shareMessage', { url: link.url }) })
    } catch {
      setNotice(t('error.generic'))
    } finally {
      setBusy(false)
    }
  }
  const askShare = () =>
    Alert.alert(t('safety.shareTitle'), t('safety.shareBody'), [
      { text: t('safety.shareSms'), onPress: () => void share(true) },
      { text: t('safety.shareApps'), onPress: () => void share(false) },
      {
        text: t('safety.stopSharing'),
        onPress: () =>
          void api.stopSharing(trip.id).then(
            () => setNotice(t('safety.sharingOff')),
            () => setNotice(t('error.generic')),
          ),
      },
      { text: t('safety.cancel'), style: 'cancel' },
    ])

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        {canShare && (
          <Pressable
            style={[styles.button, styles.share]}
            onPress={askShare}
            disabled={busy}
            accessibilityRole="button"
          >
            <Text style={styles.shareText}>{t('safety.share')}</Text>
          </Pressable>
        )}
        {canSos && (
          <Pressable
            style={[styles.button, styles.sos]}
            onPress={askSos}
            disabled={busy}
            accessibilityRole="button"
            accessibilityHint={t('safety.sosBody')}
          >
            <Text style={styles.sosText}>{t('safety.sos')}</Text>
          </Pressable>
        )}
      </View>
      {receipt && (
        <View style={styles.banner} accessibilityLiveRegion="assertive">
          <Text style={styles.bannerText}>{t('safety.sosSent')}</Text>
          <Text style={styles.bannerSub}>
            {receipt.contactsNotified > 0
              ? t('safety.sosContacts', { count: receipt.contactsNotified })
              : t('safety.sosNoContacts')}
          </Text>
        </View>
      )}
      {notice && <Text style={styles.notice}>{notice}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  button: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
  },
  share: { borderWidth: 1, borderColor: colors.brand },
  shareText: { color: colors.brandDark, fontWeight: '600' },
  sos: { backgroundColor: colors.danger },
  sosText: { color: '#ffffff', fontWeight: '700' },
  banner: { padding: spacing.md, borderRadius: radius.md, backgroundColor: '#fef2f2', gap: 2 },
  bannerText: { color: colors.danger, fontWeight: '700' },
  bannerSub: { color: colors.text },
  notice: { color: colors.muted, textAlign: 'center' },
})

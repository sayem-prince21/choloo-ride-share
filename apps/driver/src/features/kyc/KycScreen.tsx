import {
  ApiError,
  Button,
  TextField,
  colors,
  radius,
  spacing,
  useRealtimeEvent,
} from '@choloo/mobile-core'
import { KycProfileSchema, KycVehicleSchema, REALTIME_EVENTS, VEHICLE_TYPES } from '@choloo/types'
import type { KycContentType, KycDocumentType, KycOverview, VehicleType } from '@choloo/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import * as ImagePicker from 'expo-image-picker'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { realtime } from '../../shared/api'
import { useSession } from '../../shared/session'
import { KYC_KEY, kycApi } from './kyc-api'

/**
 * Step-by-step verification: details → vehicle → documents → send. Photos are
 * compressed on the phone (quality 0.6) so uploads work on slow 3G.
 */
export function KycScreen({ kyc }: { kyc: KycOverview }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const signOut = useSession((state) => state.signOut)
  const setKyc = (next: KycOverview) => queryClient.setQueryData(KYC_KEY, next)
  useRealtimeEvent(realtime, REALTIME_EVENTS.kycUpdated, () =>
    queryClient.invalidateQueries({ queryKey: KYC_KEY }),
  )

  const editable = kyc.status === 'incomplete' || kyc.status === 'rejected'
  const submit = useMutation({ mutationFn: kycApi.submit, onSuccess: setKyc })

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{t('kyc.title')}</Text>
      <StatusBanner kyc={kyc} />

      {editable && (
        <>
          <ProfileForm kyc={kyc} onSaved={setKyc} />
          <VehicleForm kyc={kyc} onSaved={setKyc} />
          {kyc.vehicle && <Documents kyc={kyc} onSaved={setKyc} />}
          {submit.error && <ErrorText error={submit.error} />}
          <Button
            label={t('kyc.submit')}
            onPress={() => submit.mutate()}
            disabled={!kyc.canSubmit}
            loading={submit.isPending}
          />
          {!kyc.canSubmit && <Text style={styles.hint}>{t('kyc.submitHint')}</Text>}
        </>
      )}
      <Button label={t('common.signOut')} variant="secondary" onPress={() => void signOut()} />
    </ScrollView>
  )
}

function StatusBanner({ kyc }: { kyc: KycOverview }) {
  const { t } = useTranslation()
  const tone =
    kyc.status === 'rejected' || kyc.status === 'suspended' ? styles.bannerBad : styles.banner
  return (
    <View style={tone}>
      <Text style={styles.bannerTitle}>{t(`kyc.status.${kyc.status}`)}</Text>
      <Text style={styles.bannerBody}>{t(`kyc.statusHint.${kyc.status}`)}</Text>
      {kyc.statusReason && <Text style={styles.bannerBody}>“{kyc.statusReason}”</Text>}
    </View>
  )
}

function ProfileForm({ kyc, onSaved }: { kyc: KycOverview; onSaved: (k: KycOverview) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(kyc.name ?? '')
  const [licenseNumber, setLicenseNumber] = useState(kyc.licenseNumber ?? '')
  const [error, setError] = useState<string>()
  const save = useMutation({ mutationFn: kycApi.saveProfile, onSuccess: onSaved })

  return (
    <Section title={t('kyc.step1')} done={Boolean(kyc.name && kyc.licenseNumber)}>
      <TextField label={t('kyc.name')} value={name} onChangeText={setName} />
      <TextField
        label={t('kyc.license')}
        value={licenseNumber}
        onChangeText={setLicenseNumber}
        autoCapitalize="characters"
      />
      {error && <Text style={styles.error}>{error}</Text>}
      {save.error && <ErrorText error={save.error} />}
      <Button
        label={t('kyc.save')}
        variant="secondary"
        loading={save.isPending}
        onPress={() => {
          const parsed = KycProfileSchema.safeParse({ name, licenseNumber })
          setError(parsed.success ? undefined : t('kyc.checkFields'))
          if (parsed.success) save.mutate(parsed.data)
        }}
      />
    </Section>
  )
}

function VehicleForm({ kyc, onSaved }: { kyc: KycOverview; onSaved: (k: KycOverview) => void }) {
  const { t } = useTranslation()
  const [type, setType] = useState<VehicleType>(kyc.vehicle?.type ?? 'bike')
  const [plateNumber, setPlate] = useState(kyc.vehicle?.plateNumber ?? '')
  const [model, setModel] = useState(kyc.vehicle?.model ?? '')
  const [color, setColor] = useState(kyc.vehicle?.color ?? '')
  const [error, setError] = useState<string>()
  const save = useMutation({ mutationFn: kycApi.saveVehicle, onSuccess: onSaved })

  return (
    <Section title={t('kyc.step2')} done={Boolean(kyc.vehicle)}>
      <View style={styles.choices}>
        {VEHICLE_TYPES.map((option) => (
          <Pressable
            key={option}
            onPress={() => setType(option)}
            style={[styles.choice, type === option && styles.choiceOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: type === option }}
          >
            <Text style={type === option ? styles.choiceTextOn : styles.choiceText}>
              {t(`vehicle.${option}`)}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label={t('kyc.plate')}
        placeholder="DHAKA METRO-HA 12-3456"
        value={plateNumber}
        onChangeText={setPlate}
        autoCapitalize="characters"
      />
      <TextField label={t('kyc.model')} value={model} onChangeText={setModel} />
      <TextField label={t('kyc.color')} value={color} onChangeText={setColor} />
      {error && <Text style={styles.error}>{error}</Text>}
      {save.error && <ErrorText error={save.error} />}
      <Button
        label={t('kyc.save')}
        variant="secondary"
        loading={save.isPending}
        onPress={() => {
          const parsed = KycVehicleSchema.safeParse({ type, plateNumber, model, color })
          setError(parsed.success ? undefined : t('kyc.checkFields'))
          if (parsed.success) save.mutate(parsed.data)
        }}
      />
    </Section>
  )
}

function Documents({ kyc, onSaved }: { kyc: KycOverview; onSaved: (k: KycOverview) => void }) {
  const { t } = useTranslation()
  const byType = new Map(kyc.documents.map((doc) => [doc.type, doc]))
  const required = [...new Set([...kyc.missing, ...kyc.documents.map((doc) => doc.type)])]

  return (
    <Section title={t('kyc.step3')} done={kyc.missing.length === 0}>
      {required.map((type) => (
        <DocumentRow key={type} type={type} doc={byType.get(type)} onSaved={onSaved} />
      ))}
    </Section>
  )
}

function DocumentRow({
  type,
  doc,
  onSaved,
}: {
  type: KycDocumentType
  doc: KycOverview['documents'][number] | undefined
  onSaved: (k: KycOverview) => void
}) {
  const { t } = useTranslation()
  const upload = useMutation({
    mutationFn: (file: { uri: string; mimeType: KycContentType }) =>
      kycApi.uploadDocument(type, file),
    onSuccess: onSaved,
  })
  const [permissionDenied, setPermissionDenied] = useState(false)

  async function pick(source: 'camera' | 'library') {
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.6,
      ...(type === 'selfie' && { cameraType: ImagePicker.CameraType.front }),
    }
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) {
      setPermissionDenied(true)
      return
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options)
    const asset = result.assets?.[0]
    if (result.canceled || !asset) return
    const mimeType = asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg'
    upload.mutate({ uri: asset.uri, mimeType })
  }

  const state = upload.isPending ? 'uploading' : (doc?.status ?? 'missing')
  return (
    <View style={styles.docRow}>
      <View style={styles.docText}>
        <Text style={styles.docName}>{t(`kyc.doc.${type}`)}</Text>
        <Text style={[styles.docState, state === 'rejected' && styles.error]}>
          {t(`kyc.docState.${state}`)}
        </Text>
        {doc?.status === 'rejected' && doc.rejectionReason && (
          <Text style={styles.error}>{doc.rejectionReason}</Text>
        )}
        {permissionDenied && <Text style={styles.error}>{t('kyc.needCamera')}</Text>}
        {upload.error && <ErrorText error={upload.error} />}
      </View>
      <View style={styles.docButtons}>
        <Text style={styles.link} onPress={() => void pick('camera')}>
          {t('kyc.takePhoto')}
        </Text>
        {/* A selfie must be taken live, not picked from the gallery. */}
        {type !== 'selfie' && (
          <Text style={styles.link} onPress={() => void pick('library')}>
            {t('kyc.fromGallery')}
          </Text>
        )}
      </View>
    </View>
  )
}

function Section({
  title,
  done,
  children,
}: {
  title: string
  done: boolean
  children: React.ReactNode
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {done ? '✓ ' : ''}
        {title}
      </Text>
      {children}
    </View>
  )
}

function ErrorText({ error }: { error: Error }) {
  const { t } = useTranslation()
  return (
    <Text style={styles.error}>
      {error instanceof ApiError ? error.message : t('error.generic')}
    </Text>
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, padding: spacing.lg },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  banner: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: '#ecfdf5',
    gap: spacing.xs,
  },
  bannerBad: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: '#fef2f2',
    gap: spacing.xs,
  },
  bannerTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  bannerBody: { color: colors.text, fontSize: 14, lineHeight: 20 },
  section: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  choices: { flexDirection: 'row', gap: spacing.sm },
  choice: {
    flex: 1,
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceOn: { borderColor: colors.brand, backgroundColor: '#ecfdf5' },
  choiceText: { color: colors.text },
  choiceTextOn: { color: colors.brandDark, fontWeight: '700' },
  docRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.background,
  },
  docText: { flex: 1, gap: 2 },
  docName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  docState: { color: colors.muted, fontSize: 13 },
  docButtons: { gap: spacing.sm, alignItems: 'flex-end' },
  link: { color: colors.brandDark, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 13 },
})

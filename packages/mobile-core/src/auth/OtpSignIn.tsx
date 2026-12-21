import { BdPhoneSchema } from '@choloo/types'
import type { AuthSession, UserRole } from '@choloo/types'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { NetworkError } from '../api/http'
import { Button } from '../ui/Button'
import { TextField } from '../ui/TextField'
import { colors, spacing } from '../ui/theme'
import type { AuthApi } from './api'

interface OtpSignInProps {
  authApi: AuthApi
  /** Which account type may use this app: 'rider' or 'driver'. */
  /** Accounts that may sign in to this app. */
  roles: readonly UserRole[]
  onSignedIn: (session: AuthSession) => void
}

/** Phone number → SMS code → signed in. Used as-is by both apps. */
export function OtpSignIn({ authApi, roles, onSignedIn }: OtpSignInProps) {
  const { t } = useTranslation()
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [phoneError, setPhoneError] = useState<string>()

  const sendCode = useMutation({ mutationFn: authApi.requestOtp })
  const checkCode = useMutation({
    mutationFn: authApi.verifyOtp,
    onSuccess: (session) => {
      if (roles.includes(session.user.role)) onSignedIn(session)
    },
  })

  const codeSent = sendCode.isSuccess
  const wrongRole = checkCode.isSuccess && !roles.includes(checkCode.data.user.role)
  const failure = checkCode.error ?? sendCode.error
  const errorMessage = wrongRole
    ? t('auth.wrongRole')
    : failure instanceof NetworkError
      ? t('error.network')
      : failure?.message

  function submitPhone() {
    const parsed = BdPhoneSchema.safeParse(phone)
    setPhoneError(parsed.success ? undefined : parsed.error.issues[0]?.message)
    if (parsed.success) sendCode.mutate({ phone: parsed.data })
  }

  function changeNumber() {
    sendCode.reset()
    checkCode.reset()
    setCode('')
  }

  return (
    <View style={styles.container}>
      {!codeSent ? (
        <>
          <TextField
            label={t('auth.phoneLabel')}
            placeholder={t('auth.phonePlaceholder')}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            maxLength={11}
            error={phoneError}
          />
          <Button label={t('auth.sendCode')} onPress={submitPhone} loading={sendCode.isPending} />
        </>
      ) : (
        <>
          <Text style={styles.hint}>{t('auth.codeSentTo', { phone })}</Text>
          <TextField
            label={t('auth.codeLabel')}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            maxLength={6}
            autoFocus
          />
          <Button
            label={t('auth.signIn')}
            onPress={() => checkCode.mutate({ phone, code })}
            loading={checkCode.isPending}
            disabled={code.length !== 6}
          />
          <Button label={t('auth.changeNumber')} onPress={changeNumber} variant="secondary" />
        </>
      )}
      {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  hint: { color: colors.muted, fontSize: 14 },
  error: { color: colors.danger, fontSize: 14 },
})

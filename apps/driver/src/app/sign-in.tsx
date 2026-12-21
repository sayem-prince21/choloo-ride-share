import { OtpSignIn, colors, spacing } from '@choloo/mobile-core'
import { Redirect, router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { authApi } from '../shared/api'
import { useSession } from '../shared/session'

export default function SignInScreen() {
  const { t } = useTranslation()
  const session = useSession((state) => state.session)
  const signIn = useSession((state) => state.signIn)

  if (session) return <Redirect href="/" />

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>{t('signIn.title')}</Text>
      <Text style={styles.subtitle}>{t('signIn.subtitle')}</Text>
      <OtpSignIn
        authApi={authApi}
        // New numbers start as riders and join as drivers inside the app.
        roles={['driver', 'rider']}
        onSignedIn={async (newSession) => {
          await signIn(newSession)
          router.replace('/')
        }}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.lg, gap: spacing.md, backgroundColor: colors.background },
  title: { fontSize: 28, fontWeight: '700', color: colors.text, marginTop: spacing.xl },
  subtitle: { fontSize: 16, color: colors.muted, marginBottom: spacing.md },
})

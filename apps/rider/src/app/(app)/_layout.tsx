import { useLiveTrips, usePushRegistration } from '@choloo/mobile-core'
import type { Language } from '@choloo/mobile-core'
import { Redirect, Stack } from 'expo-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { http, realtime } from '../../shared/api'
import { useSession } from '../../shared/session'

/** Every screen in this (app) group needs a signed-in rider. */
export default function SignedInLayout() {
  const { i18n } = useTranslation()
  const session = useSession((state) => state.session)
  const token = session?.accessToken

  // One live connection for the whole signed-in session.
  useEffect(() => {
    if (!token) return
    realtime.connect(token)
    return () => realtime.disconnect()
  }, [token])
  useLiveTrips(realtime)
  usePushRegistration(http, i18n.language as Language, Boolean(token))

  if (!session) return <Redirect href="/sign-in" />
  return <Stack screenOptions={{ headerShown: false }} />
}

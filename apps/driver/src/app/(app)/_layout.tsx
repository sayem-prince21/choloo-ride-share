import { Redirect, Stack } from 'expo-router'
import { useSession } from '../../shared/session'

/** Every screen in this (app) group needs a signed-in driver. */
export default function SignedInLayout() {
  const session = useSession((state) => state.session)
  if (!session) return <Redirect href="/sign-in" />
  return <Stack screenOptions={{ headerShown: false }} />
}

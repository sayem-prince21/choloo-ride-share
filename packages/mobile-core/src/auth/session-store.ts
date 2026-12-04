import type { AuthSession } from '@choloo/types'
import * as SecureStore from 'expo-secure-store'
import { create } from 'zustand'

export interface SessionState {
  session: AuthSession | null
  /** False until the saved session has been read from the device. */
  hydrated: boolean
  hydrate: () => Promise<void>
  signIn: (session: AuthSession) => Promise<void>
  signOut: () => Promise<void>
}

/**
 * The signed-in user, saved in the phone's encrypted keychain/keystore
 * (never in plain AsyncStorage), so it survives app restarts.
 */
export function createSessionStore(storageKey: string) {
  return create<SessionState>((set) => ({
    session: null,
    hydrated: false,
    hydrate: async () => {
      const session = await readSession(storageKey)
      set({ session, hydrated: true })
    },
    signIn: async (session) => {
      await SecureStore.setItemAsync(storageKey, JSON.stringify(session))
      set({ session })
    },
    signOut: async () => {
      await SecureStore.deleteItemAsync(storageKey)
      set({ session: null })
    },
  }))
}

/** Reads the saved session directly. Background tasks use this: they run without the UI. */
export async function readSession(storageKey: string): Promise<AuthSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(storageKey)
    return raw ? (JSON.parse(raw) as AuthSession) : null
  } catch {
    return null
  }
}

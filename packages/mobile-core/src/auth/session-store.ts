import type { AuthSession } from '@choloo/types'
import * as SecureStore from 'expo-secure-store'
import { create } from 'zustand'

export interface SessionState {
  session: AuthSession | null
  /** False until the saved session has been read from the device. */
  hydrated: boolean
  hydrate: () => Promise<void>
  signIn: (session: AuthSession) => Promise<void>
  /** Renews the access token with the refresh token. False means: sign in again. */
  refresh: () => Promise<boolean>
  signOut: () => Promise<void>
}

/**
 * The signed-in user, saved in the phone's encrypted keychain/keystore
 * (never in plain AsyncStorage), so it survives app restarts.
 */
export function createSessionStore(storageKey: string, apiUrl: string) {
  return create<SessionState>((set, get) => ({
    session: null,
    hydrated: false,
    hydrate: async () => {
      const session = await readSession(storageKey)
      set({ session, hydrated: true })
    },
    signIn: async (session) => {
      await writeSession(storageKey, session)
      set({ session })
    },
    refresh: async () => {
      const session = await refreshSession(apiUrl, storageKey)
      set({ session })
      return session !== null
    },
    signOut: async () => {
      const refreshToken = get().session?.refreshToken
      await SecureStore.deleteItemAsync(storageKey)
      set({ session: null })
      // Tell the server too, so this device's refresh token stops working. Best effort.
      if (refreshToken) {
        await fetch(`${apiUrl}/auth/logout`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        }).catch(() => undefined)
      }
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

async function writeSession(storageKey: string, session: AuthSession): Promise<void> {
  await SecureStore.setItemAsync(storageKey, JSON.stringify(session))
}

const inFlight = new Map<string, Promise<AuthSession | null>>()

/**
 * Trades the saved refresh token for a new pair and saves it. Works without the UI
 * (the driver's background location task uses it too).
 *
 * A refresh token works only once, so two refreshes must never run at the same
 * time: callers share the one in flight. Resolves null when the user must sign in
 * again; the saved session is then removed.
 */
export function refreshSession(apiUrl: string, storageKey: string): Promise<AuthSession | null> {
  const running = inFlight.get(storageKey)
  if (running) return running

  const job = (async () => {
    const saved = await readSession(storageKey)
    if (!saved?.refreshToken) return null
    let response: Response
    try {
      response = await fetch(`${apiUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: saved.refreshToken }),
      })
    } catch {
      // Offline: keep the session; the next request will try again.
      return saved
    }
    if (response.ok) {
      const next = (await response.json()) as AuthSession
      await writeSession(storageKey, next)
      return next
    }
    // Someone else (another part of the app) may have refreshed meanwhile.
    const latest = await readSession(storageKey)
    if (latest && latest.refreshToken !== saved.refreshToken) return latest
    if (response.status === 401) {
      await SecureStore.deleteItemAsync(storageKey)
      return null
    }
    return saved
  })().finally(() => inFlight.delete(storageKey))

  inFlight.set(storageKey, job)
  return job
}

import type { AuthSession } from '@choloo/types'
import { create } from 'zustand'

const STORAGE_KEY = 'choloo.admin.session'

interface SessionState {
  session: AuthSession | null
  signIn: (session: AuthSession) => void
  signOut: () => void
}

/**
 * The signed-in admin. Kept in sessionStorage: it survives a page reload but is
 * gone when the tab closes, which is the safer default for an admin tool.
 */
export const useSession = create<SessionState>((set) => ({
  session: readStoredSession(),
  signIn: (session) => {
    writeStoredSession(session)
    set({ session })
  },
  signOut: () => {
    writeStoredSession(null)
    set({ session: null })
  },
}))

function readStoredSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as AuthSession) : null
  } catch {
    return null
  }
}

function writeStoredSession(session: AuthSession | null): void {
  try {
    if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage can be unavailable (private mode). The session still lives in memory.
  }
}

import type { AuthSession, User } from '@choloo/types'
import { create } from 'zustand'

const STORAGE_KEY = 'choloo.admin.session'

interface SessionState {
  session: AuthSession | null
  signIn: (session: AuthSession) => void
  signOut: () => void
  /** Refreshes the stored user, e.g. after their admin role changed. */
  updateUser: (user: User) => void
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
  updateUser: (user) =>
    set((state) => {
      if (!state.session) return state
      const session = { ...state.session, user }
      writeStoredSession(session)
      return { session }
    }),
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

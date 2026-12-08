import type { AuthSession } from '@choloo/types'
import { create } from 'zustand'

const STORAGE_KEY = 'choloo.rider.session'

const DEFAULT_DEMO_RIDER_SESSION: AuthSession = {
  accessToken: 'demo-rider-token-01711223344',
  user: {
    id: 'rider-demo-1',
    phone: '01711223344',
    name: 'যাত্রী (Demo Rider)',
    role: 'rider',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
}

interface RiderSessionState {
  session: AuthSession | null
  signIn: (session: AuthSession) => void
  signOut: () => void
}

export const useRiderSession = create<RiderSessionState>((set) => ({
  session: readStoredRiderSession(),
  signIn: (session) => {
    writeStoredRiderSession(session)
    set({ session })
  },
  signOut: () => {
    writeStoredRiderSession('signed_out')
    set({ session: null })
  },
}))

function readStoredRiderSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === 'signed_out') return null
    if (raw) return JSON.parse(raw) as AuthSession
    return DEFAULT_DEMO_RIDER_SESSION
  } catch {
    return DEFAULT_DEMO_RIDER_SESSION
  }
}

function writeStoredRiderSession(value: AuthSession | 'signed_out'): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      value === 'signed_out' ? 'signed_out' : JSON.stringify(value),
    )
  } catch {
    // Storage unavailable in private mode.
  }
}

import type { AuthSession } from '@choloo/types'
import { create } from 'zustand'

export type PaymentPreference = 'cash' | 'bkash' | 'nagad'

export interface RiderProfile {
  id: string
  phone: string
  name: string | null
  email: string | null
  emergencyContact: string | null
  preferredPayment: PaymentPreference
  role: 'rider'
  createdAt: string
}

export interface RiderAuthSession extends Omit<AuthSession, 'user'> {
  user: RiderProfile
}

export type AuthModalMode = 'login' | 'signup'

interface OpenAuthModalOptions {
  mode?: AuthModalMode
  reason?: string
  onSuccess?: (session: RiderAuthSession) => void
}

interface RiderSessionState {
  session: RiderAuthSession | null
  authReady: boolean
  setAuthReady: (ready: boolean) => void
  signIn: (session: RiderAuthSession) => void
  updateProfile: (user: RiderProfile) => void
  signOut: () => void
}

/**
 * Passenger session stays strictly in JS memory (never written to localStorage
 * or sessionStorage) and is rehydrated on refresh via the server's HttpOnly cookie.
 */
export const useRiderSession = create<RiderSessionState>((set) => ({
  session: null,
  authReady: false,
  setAuthReady: (authReady) => set({ authReady }),
  signIn: (session) => set({ session, authReady: true }),
  updateProfile: (user) =>
    set((state) => (state.session ? { session: { ...state.session, user } } : state)),
  signOut: () => set({ session: null, authReady: true }),
}))

interface AuthModalState {
  open: boolean
  mode: AuthModalMode
  reason: string | null
  onSuccess: ((session: RiderAuthSession) => void) | null
  openModal: (options?: OpenAuthModalOptions) => void
  closeModal: () => void
}

export const useRiderAuthModal = create<AuthModalState>((set) => ({
  open: false,
  mode: 'login',
  reason: null,
  onSuccess: null,
  openModal: (options) =>
    set({
      open: true,
      mode: options?.mode ?? 'login',
      reason: options?.reason ?? null,
      onSuccess: options?.onSuccess ?? null,
    }),
  closeModal: () =>
    set({
      open: false,
      reason: null,
      onSuccess: null,
    }),
}))

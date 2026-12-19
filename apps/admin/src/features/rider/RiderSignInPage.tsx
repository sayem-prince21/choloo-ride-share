import { Navigate, useLocation, useNavigate } from 'react-router'
import { RiderAuthCard } from './RiderAuthCard'
import { useRiderSession } from './session'
import type { AuthModalMode } from './session'

export function RiderSignInPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const session = useRiderSession((s) => s.session)
  const navState = location.state as { from?: string; mode?: AuthModalMode } | null

  if (session) return <Navigate to={navState?.from ?? '/'} replace />

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center py-6 sm:py-10">
      <div className="w-full rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <RiderAuthCard
          initialMode={navState?.mode ?? 'login'}
          onAuthenticated={() => {
            void navigate(navState?.from ?? '/', { replace: true })
          }}
        />
      </div>
    </div>
  )
}

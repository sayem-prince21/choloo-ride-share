import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useSession } from './session'

/** Renders its children only for a signed-in admin; everyone else goes to /login. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const role = useSession((state) => state.session?.user.role)
  if (role !== 'admin') return <Navigate to="/admin/login" replace />
  return children
}

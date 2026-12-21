import type { AdminPermission } from '@choloo/types'
import type { ReactNode } from 'react'
import { useCan } from './useAdmin'

/** Shows `children` only to admins whose role allows `permission`. */
export function RequirePermission({
  permission,
  children,
}: {
  permission: AdminPermission
  children: ReactNode
}) {
  const allowed = useCan(permission)
  if (!allowed) {
    return <p className="text-slate-500">Your admin role doesn't have access to this page.</p>
  }
  return children
}

import { adminCan } from '@choloo/types'
import type { AdminPermission, User } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { http } from '../../shared/api/http'
import { useSession } from './session'

const RECHECK_EVERY_MS = 60_000

/**
 * Keeps the signed-in admin's role fresh: a super admin may change it at any time.
 * The API enforces roles on every request anyway; this only keeps the screens honest.
 */
export function useAdminSync(): void {
  const updateUser = useSession((state) => state.updateUser)
  const signOut = useSession((state) => state.signOut)
  const me = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => http<User>('/auth/me'),
    refetchInterval: RECHECK_EVERY_MS,
  })
  useEffect(() => {
    if (!me.data) return
    if (me.data.role !== 'admin') signOut()
    else updateUser(me.data)
  }, [me.data, updateUser, signOut])
}

/** Whether the signed-in admin's role allows `permission`. */
export function useCan(permission: AdminPermission): boolean {
  const adminRole = useSession((state) => state.session?.user.adminRole)
  return adminCan(adminRole, permission)
}

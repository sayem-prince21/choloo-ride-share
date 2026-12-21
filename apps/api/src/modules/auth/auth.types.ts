import type { AdminPermission, AdminRole, UserRole } from '@choloo/types'
import type { Request } from 'express'

/** What we put inside the JWT. Keep it small: it travels with every request. */
export interface JwtPayload {
  sub: string
  role: UserRole
}

/** The signed-in user, as handlers see it through @CurrentUser(). */
export interface AuthUser {
  id: string
  role: UserRole
  /** Admins only; read fresh from the database on every admin request. */
  adminRole?: AdminRole | null
}

export interface AuthenticatedRequest extends Request {
  user: AuthUser
}

/** Metadata key under which @Auth(...roles) stores the allowed roles. */
export const ROLES_KEY = 'roles'

/** Metadata key under which @AdminOnly(permission) stores the permission it needs. */
export const PERMISSION_KEY = 'adminPermission'
export type { AdminPermission }

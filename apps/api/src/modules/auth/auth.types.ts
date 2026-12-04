import type { UserRole } from '@choloo/types'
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
}

export interface AuthenticatedRequest extends Request {
  user: AuthUser
}

/** Metadata key under which @Auth(...roles) stores the allowed roles. */
export const ROLES_KEY = 'roles'

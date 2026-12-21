import { SetMetadata, UseGuards, applyDecorators, createParamDecorator } from '@nestjs/common'
import type { ExecutionContext } from '@nestjs/common'
import type { AdminPermission, UserRole } from '@choloo/types'
import { PERMISSION_KEY, ROLES_KEY } from './auth.types.js'
import type { AuthUser, AuthenticatedRequest } from './auth.types.js'
import { JwtAuthGuard } from './jwt-auth.guard.js'

/**
 * Protects a route or controller. With no roles any signed-in user may call it;
 * with roles only those may: `@Auth('driver')`.
 */
export function Auth(...roles: UserRole[]) {
  return applyDecorators(SetMetadata(ROLES_KEY, roles), UseGuards(JwtAuthGuard))
}

/**
 * Admin-panel routes. Only admins whose role has `permission` (see ADMIN_PERMISSIONS
 * in @choloo/types) get through: `@AdminOnly('team.manage')`.
 */
export function AdminOnly(permission: AdminPermission) {
  return applyDecorators(
    SetMetadata(ROLES_KEY, ['admin']),
    SetMetadata(PERMISSION_KEY, permission),
    UseGuards(JwtAuthGuard),
  )
}

/** The signed-in user, inside a route protected by @Auth(). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
)

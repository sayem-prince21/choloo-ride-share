import { SetMetadata, UseGuards, applyDecorators, createParamDecorator } from '@nestjs/common'
import type { ExecutionContext } from '@nestjs/common'
import type { UserRole } from '@choloo/types'
import { ROLES_KEY } from './auth.types.js'
import type { AuthUser, AuthenticatedRequest } from './auth.types.js'
import { JwtAuthGuard } from './jwt-auth.guard.js'

/**
 * Protects a route or controller. With no roles any signed-in user may call it;
 * with roles only those may: `@Auth('driver')`.
 */
export function Auth(...roles: UserRole[]) {
  return applyDecorators(SetMetadata(ROLES_KEY, roles), UseGuards(JwtAuthGuard))
}

/** The signed-in user, inside a route protected by @Auth(). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
)

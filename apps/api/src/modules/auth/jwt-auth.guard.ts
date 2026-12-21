import { ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common'
import type { CanActivate, ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { adminCan } from '@choloo/types'
import type { AdminPermission, UserRole } from '@choloo/types'
import { eq } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { users } from '../../infrastructure/database/schema.js'
import { PERMISSION_KEY, ROLES_KEY } from './auth.types.js'
import type { AuthenticatedRequest, JwtPayload } from './auth.types.js'

/**
 * Checks the Bearer token, then the roles set by @Auth(...roles), then the admin
 * permission set by @AdminOnly(permission).
 *
 * A token says what the user was when they signed in. For admins that is not good
 * enough: when a support agent is removed or demoted it must take effect at once,
 * not when their 7-day token runs out. So for admin tokens the role is re-read from
 * the database on every request. Admin traffic is small, so this costs nothing.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const token = extractBearerToken(request.headers.authorization)
    if (!token) throw new UnauthorizedException('Missing access token')

    let payload: JwtPayload
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token)
    } catch {
      throw new UnauthorizedException('Invalid or expired access token')
    }
    request.user = { id: payload.sub, role: payload.role }

    if (payload.role === 'admin') {
      const [current] = await this.db
        .select({ role: users.role, adminRole: users.adminRole })
        .from(users)
        .where(eq(users.id, payload.sub))
        .limit(1)
      if (!current) throw new UnauthorizedException('Account no longer exists')
      request.user = { id: payload.sub, role: current.role, adminRole: current.adminRole }
    }

    const allowedRoles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (allowedRoles?.length && !allowedRoles.includes(request.user.role)) {
      throw new ForbiddenException('Your account cannot do this')
    }

    const permission = this.reflector.getAllAndOverride<AdminPermission | undefined>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    )
    if (permission && !adminCan(request.user.adminRole, permission)) {
      throw new ForbiddenException('Your admin role cannot do this')
    }
    return true
  }
}

function extractBearerToken(header: string | undefined): string | null {
  const [scheme, token] = header?.split(' ') ?? []
  return scheme === 'Bearer' && token ? token : null
}

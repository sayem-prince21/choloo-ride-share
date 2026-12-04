import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common'
import type { CanActivate, ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import type { UserRole } from '@choloo/types'
import { ROLES_KEY } from './auth.types.js'
import type { AuthenticatedRequest, JwtPayload } from './auth.types.js'

/** Checks the Bearer token, then the role list set by @Auth(...roles). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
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

    const allowedRoles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (allowedRoles?.length && !allowedRoles.includes(payload.role)) {
      throw new ForbiddenException('Your account cannot do this')
    }
    return true
  }
}

function extractBearerToken(header: string | undefined): string | null {
  const [scheme, token] = header?.split(' ') ?? []
  return scheme === 'Bearer' && token ? token : null
}

import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { UserRole } from '@choloo/types'
import { and, eq, gt, isNull } from 'drizzle-orm'
import type { Env } from '../../config/env.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { refreshTokens } from '../../infrastructure/database/schema.js'

/**
 * Two requests from the same phone can race to refresh with the same token (app in
 * the foreground and a background task). Within this window a second use is
 * refused without signing the device out.
 */
const REUSE_GRACE_MS = 30_000

/**
 * Rotating refresh tokens. Each token works once; using it returns a new one from
 * the same family. A used token that comes back later means it was copied, so the
 * whole family is revoked and that device has to sign in again.
 */
@Injectable()
export class RefreshTokenService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Starts a new family, i.e. a new signed-in device. */
  issue(userId: string, role: UserRole): Promise<string> {
    return this.create(userId, role, randomUUID())
  }

  /** Uses `token` once. Returns the owner and a fresh token from the same family. */
  async rotate(token: string, roleOf: (userId: string) => Promise<UserRole | null>) {
    const tokenHash = hash(token)
    const now = new Date()

    const [used] = await this.db
      .update(refreshTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.usedAt),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, now),
        ),
      )
      .returning()

    if (!used) {
      await this.handleRejected(tokenHash, now)
      throw new UnauthorizedException('Please sign in again')
    }

    const role = await roleOf(used.userId)
    if (!role) throw new UnauthorizedException('Account no longer exists')
    return {
      userId: used.userId,
      refreshToken: await this.create(used.userId, role, used.familyId),
    }
  }

  /** Signs one device out (the family the token belongs to). */
  async revokeFamilyOf(token: string): Promise<void> {
    const [row] = await this.db
      .select({ familyId: refreshTokens.familyId })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hash(token)))
      .limit(1)
    if (row) await this.revokeFamily(row.familyId)
  }

  /** Signs a user out on every device, e.g. when removed from the admin team. */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)))
  }

  private async handleRejected(tokenHash: string, now: Date): Promise<void> {
    const [row] = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1)
    // A token that was already used, outside the grace window: treat it as stolen.
    if (row?.usedAt && !row.revokedAt && now.getTime() - row.usedAt.getTime() > REUSE_GRACE_MS) {
      await this.revokeFamily(row.familyId)
    }
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)))
  }

  private async create(userId: string, role: UserRole, familyId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url')
    await this.db.insert(refreshTokens).values({
      userId,
      familyId,
      tokenHash: hash(token),
      expiresAt: new Date(Date.now() + this.lifetimeMs(role)),
    })
    return token
  }

  private lifetimeMs(role: UserRole): number {
    return role === 'admin'
      ? this.config.get('ADMIN_REFRESH_TOKEN_TTL_HOURS', { infer: true }) * 3600_000
      : this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) * 86_400_000
  }
}

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

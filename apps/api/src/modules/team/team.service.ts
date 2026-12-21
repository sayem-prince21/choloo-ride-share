import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { AddTeamMemberInput, AdminRole, User } from '@choloo/types'
import { asc, eq } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { users } from '../../infrastructure/database/schema.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { RefreshTokenService } from '../auth/refresh-token.service.js'
import { UsersService } from '../users/users.service.js'

/**
 * The admin team: who may use the admin panel and as what. Only super admins get
 * here. Nobody can change their own access, so a super admin cannot lock the
 * whole team out by accident: the one making changes always stays.
 */
@Injectable()
export class TeamService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly refreshTokens: RefreshTokenService,
  ) {}

  async list(): Promise<User[]> {
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'admin'))
      .orderBy(asc(users.createdAt))
    const members = await Promise.all(rows.map((row) => this.users.findById(row.id)))
    return members.filter((member): member is User => member !== null)
  }

  /** Makes a phone number an admin. They sign in to the admin panel with it. */
  async add(actor: AuthUser, input: AddTeamMemberInput): Promise<User> {
    const existing = await this.users.findOrCreateByPhone(input.phone)
    if (existing.role === 'admin') throw new ConflictException('This number is already on the team')
    if (existing.role === 'driver') {
      throw new ConflictException('This number belongs to a driver. Use another number.')
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          role: 'admin',
          adminRole: input.adminRole,
          ...(input.name && !existing.name && { name: input.name }),
        })
        .where(eq(users.id, existing.id))
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'team.added',
          targetType: 'user',
          targetId: existing.id,
          details: { phone: existing.phone, adminRole: input.adminRole },
        },
        tx,
      )
    })
    return this.mustFind(existing.id)
  }

  async changeRole(actor: AuthUser, memberId: string, adminRole: AdminRole): Promise<User> {
    const member = await this.findMember(actor, memberId)
    if (member.adminRole === adminRole) return member

    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ adminRole }).where(eq(users.id, memberId))
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'team.role_changed',
          targetType: 'user',
          targetId: memberId,
          details: { phone: member.phone, from: member.adminRole, to: adminRole },
        },
        tx,
      )
    })
    return this.mustFind(memberId)
  }

  /** Takes away admin access. The account stays, as an ordinary rider account. */
  async remove(actor: AuthUser, memberId: string): Promise<void> {
    const member = await this.findMember(actor, memberId)
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ role: 'rider', adminRole: null }).where(eq(users.id, memberId))
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'team.removed',
          targetType: 'user',
          targetId: memberId,
          details: { phone: member.phone, adminRole: member.adminRole },
        },
        tx,
      )
    })
    // Sign them out of the admin panel everywhere.
    await this.refreshTokens.revokeAllForUser(memberId)
  }

  private async findMember(actor: AuthUser, memberId: string): Promise<User> {
    if (memberId === actor.id) {
      throw new ConflictException('You cannot change your own access. Ask another super admin.')
    }
    const member = await this.users.findById(memberId)
    if (!member || member.role !== 'admin') throw new NotFoundException('Team member not found')
    return member
  }

  private async mustFind(id: string): Promise<User> {
    const user = await this.users.findById(id)
    if (!user) throw new NotFoundException('Team member not found')
    return user
  }
}

import { Inject, Injectable } from '@nestjs/common'
import type { AuditAction, AuditEntry, ListAuditQuery } from '@choloo/types'
import { desc, eq, lt } from 'drizzle-orm'
import { DATABASE, READ_DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { auditLog, users } from '../../infrastructure/database/schema.js'

export interface AuditRecord {
  actorId: string
  action: AuditAction
  targetType: AuditEntry['targetType']
  targetId: string
  details?: Record<string, unknown>
}

/** Writes and reads the admin audit log. Entries are never edited or deleted. */
@Injectable()
export class AuditService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    /** The log is read for display only; a few seconds old is fine. */
    @Inject(READ_DATABASE) private readonly reader: Database,
  ) {}

  /**
   * Pass the transaction (`tx`) the change itself runs in, so the change and its
   * audit entry are saved together or not at all.
   */
  async record(entry: AuditRecord, tx: Pick<Database, 'insert'> = this.db): Promise<void> {
    await tx.insert(auditLog).values({ ...entry, details: entry.details ?? {} })
  }

  async list(query: ListAuditQuery): Promise<AuditEntry[]> {
    const rows = await this.reader
      .select({
        entry: auditLog,
        actor: { id: users.id, name: users.name, phone: users.phone },
      })
      .from(auditLog)
      .innerJoin(users, eq(users.id, auditLog.actorId))
      .where(query.before ? lt(auditLog.createdAt, new Date(query.before)) : undefined)
      .orderBy(desc(auditLog.createdAt))
      .limit(query.limit)

    return rows.map(({ entry, actor }) => ({
      id: entry.id,
      actor,
      action: entry.action,
      targetType: entry.targetType as AuditEntry['targetType'],
      targetId: entry.targetId,
      details: entry.details,
      createdAt: entry.createdAt.toISOString(),
    }))
  }
}

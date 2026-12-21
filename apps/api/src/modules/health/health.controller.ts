import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import { Redis } from 'ioredis'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'

@Controller('health')
export class HealthController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Liveness: the process is up. `/health` is kept for older probes. */
  @Get(['live', ''])
  live(): { status: 'ok' } {
    return { status: 'ok' }
  }

  /** Readiness: the database and Redis both answer. */
  @Get('ready')
  async ready(): Promise<{ status: 'ok' }> {
    try {
      await Promise.all([this.db.execute(sql`select 1`), this.redis.ping()])
      return { status: 'ok' }
    } catch {
      throw new ServiceUnavailableException('A dependency is not reachable')
    }
  }
}

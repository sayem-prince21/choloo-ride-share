import { Global, Inject, Module } from '@nestjs/common'
import type { OnApplicationShutdown } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import type { Env } from '../../config/env.js'
import * as schema from './schema.js'

export type Database = NodePgDatabase<typeof schema>

/** Injection tokens. Inject with `@Inject(DATABASE) private readonly db: Database`. */
export const DATABASE = Symbol('DATABASE')
const PG_POOL = Symbol('PG_POOL')

function createMockDatabase(): Database {
  const noOpChain = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === 'then') return undefined
        if (prop === 'execute') return async () => []
        return () => noOpChain
      },
    },
  )
  const noOpQuery = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
  }
  return new Proxy({} as Database, {
    get: (_target, prop) => {
      if (prop === 'query') return new Proxy({}, { get: () => noOpQuery })
      if (prop === 'transaction') return async (fn: (tx: Database) => Promise<unknown>) => fn(createMockDatabase())
      if (prop === 'execute') return async () => []
      return () => noOpChain
    },
  })
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Pool | null => {
        const url = config.get('DATABASE_URL', { infer: true })
        if (!url) {
          console.warn('[AI Studio] DATABASE_URL not set — using mock database')
          return null
        }
        try {
          return new Pool({ connectionString: url })
        } catch {
          console.warn('[AI Studio] Database connection failed — using mock database')
          return null
        }
      },
    },
    {
      provide: DATABASE,
      inject: [PG_POOL],
      useFactory: (pool: Pool | null): Database => {
        if (!pool) return createMockDatabase()
        try {
          return drizzle(pool, { schema })
        } catch {
          console.warn('[AI Studio] Drizzle init failed — using mock database')
          return createMockDatabase()
        }
      },
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool | null) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool?.end()
  }
}

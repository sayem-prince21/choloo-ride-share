import { Global, Inject, Module } from '@nestjs/common'
import type { OnApplicationShutdown } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Redis } from 'ioredis'
import type { Env } from '../../config/env.js'

/** Injection token. Inject with `@Inject(REDIS) private readonly redis: Redis`. */
export const REDIS = Symbol('REDIS')

function createMockRedis(): Redis {
  // MOCKED — in-memory, data lost on container sleep
  const store = new Map<string, string>()
  const mock = {
    get: async (k: string) => store.get(k) ?? null,
    set: async (k: string, v: string, ...args: unknown[]) => {
      if (args.includes('NX') && store.has(k)) return null
      store.set(k, String(v))
      return 'OK'
    },
    del: async (...keys: string[]) => {
      let deleted = 0
      for (const k of keys) if (store.delete(k)) deleted += 1
      return deleted
    },
    incr: async (k: string) => {
      const next = Number(store.get(k) ?? '0') + 1
      store.set(k, String(next))
      return next
    },
    expire: async () => 1,
    ping: async () => 'PONG',
    quit: async () => 'OK',
    disconnect: () => undefined,
    duplicate: () => mock,
    on: () => mock,
    multi: () => {
      const ops: Array<() => Promise<unknown>> = []
      const chain = {
        set: (k: string, v: string, ...args: unknown[]) => {
          ops.push(() => mock.set(k, v, ...args))
          return chain
        },
        del: (...keys: string[]) => {
          ops.push(() => mock.del(...keys))
          return chain
        },
        exec: async () => Promise.all(ops.map((op) => op().then((res) => [null, res]))),
      }
      return chain
    },
  }
  return mock as unknown as Redis
}

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Redis => {
        const url = config.get('REDIS_URL', { infer: true })
        if (!url) {
          console.warn('[AI Studio] REDIS_URL not set — using in-memory mock Redis')
          return createMockRedis()
        }
        try {
          return new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 })
        } catch {
          console.warn('[AI Studio] Redis init failed — using in-memory mock Redis')
          return createMockRedis()
        }
      },
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => undefined)
  }
}

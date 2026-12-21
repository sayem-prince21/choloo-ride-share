import { hostname } from 'node:os'
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { Redis } from 'ioredis'
import { REDIS } from '../redis/redis.module.js'
import { CircuitBreaker } from './circuit-breaker.js'
import type { BreakerOptions, BreakerSnapshot } from './circuit-breaker.js'

export const BREAKERS_PREFIX = 'breakers:'
const PUBLISH_EVERY_MS = 10_000
const SNAPSHOT_TTL_SECONDS = 30

/** One process's breakers, as stored in Redis for Admin → System. */
export interface ProcessBreakers {
  process: string
  breakers: BreakerSnapshot[]
}

/**
 * Holds every circuit breaker of this process. Each process keeps its own state (no
 * cross-process round trip on every call); a snapshot goes to Redis every 10 s and on every
 * state change, so the admin page can show all copies and workers.
 */
@Injectable()
export class BreakerRegistry implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Breakers')
  private readonly breakers = new Map<string, CircuitBreaker>()
  private readonly processId = `${hostname()}:${process.pid}`
  private timer?: NodeJS.Timeout

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.publish(), PUBLISH_EVERY_MS)
    this.timer.unref()
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer)
    await this.redis.del(`${BREAKERS_PREFIX}${this.processId}`).catch(() => undefined)
  }

  /** The breaker for one outside service; created on first use with these options. */
  get(name: string, options?: BreakerOptions): CircuitBreaker {
    let breaker = this.breakers.get(name)
    if (!breaker) {
      breaker = new CircuitBreaker(name, options, (changed) => {
        const snap = changed.snapshot()
        const message = `${changed.name} is now ${changed.state}${snap.lastError ? ` (${snap.lastError})` : ''}`
        if (changed.state === 'open') this.logger.warn(message)
        else this.logger.log(message)
        void this.publish()
      })
      this.breakers.set(name, breaker)
      void this.publish()
    }
    return breaker
  }

  local(): BreakerSnapshot[] {
    return [...this.breakers.values()].map((breaker) => breaker.snapshot())
  }

  /** Every live process's breakers (processes that stopped drop out after 30 s). */
  async cluster(): Promise<ProcessBreakers[]> {
    const keys: string[] = []
    let cursor = '0'
    do {
      const [next, batch] = await this.redis.scan(
        cursor,
        'MATCH',
        `${BREAKERS_PREFIX}*`,
        'COUNT',
        100,
      )
      cursor = next
      keys.push(...batch)
    } while (cursor !== '0')
    if (keys.length === 0) return []
    const values = await this.redis.mget(keys)
    return keys.flatMap((key, i) =>
      values[i]
        ? [
            {
              process: key.slice(BREAKERS_PREFIX.length),
              breakers: JSON.parse(values[i]) as BreakerSnapshot[],
            },
          ]
        : [],
    )
  }

  private async publish(): Promise<void> {
    if (this.breakers.size === 0) return
    try {
      await this.redis.set(
        `${BREAKERS_PREFIX}${this.processId}`,
        JSON.stringify(this.local()),
        'EX',
        SNAPSHOT_TTL_SECONDS,
      )
    } catch (error) {
      this.logger.warn(`Could not publish breaker state: ${error}`)
    }
  }
}

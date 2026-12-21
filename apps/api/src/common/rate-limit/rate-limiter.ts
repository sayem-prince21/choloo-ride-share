import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common'
import { Redis } from 'ioredis'
import { REDIS } from '../../infrastructure/redis/redis.module.js'

export interface RateLimit {
  /** Short name for logs and keys, e.g. 'otp-request-ip'. */
  name: string
  limit: number
  windowSeconds: number
}

/**
 * Fixed-window counters in Redis. Because the count lives in Redis, every copy of
 * the API shares it: running 3 copies does not triple the limit.
 */
@Injectable()
export class RateLimiter {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts one hit for `subject` and throws 429 once the limit is passed. */
  async hit(rule: RateLimit, subject: string): Promise<void> {
    const window = Math.floor(Date.now() / 1000 / rule.windowSeconds)
    const key = `ratelimit:${rule.name}:${subject}:${window}`
    const [[, count]] = (await this.redis
      .multi()
      .incr(key)
      .expire(key, rule.windowSeconds)
      .exec()) as [[Error | null, number]]
    if (count > rule.limit) {
      throw new HttpException(
        'Too many attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }
  }
}

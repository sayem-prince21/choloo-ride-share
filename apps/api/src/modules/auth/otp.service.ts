import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common'
import { Redis } from 'ioredis'
import { REDIS } from '../../infrastructure/redis/redis.module.js'

const CODE_TTL_SECONDS = 5 * 60
const RESEND_COOLDOWN_SECONDS = 60
const MAX_ATTEMPTS = 5

const keys = {
  code: (phone: string) => `otp:code:${phone}`,
  attempts: (phone: string) => `otp:attempts:${phone}`,
  cooldown: (phone: string) => `otp:cooldown:${phone}`,
}

/**
 * One-time login codes. Only a hash of the code is stored, it expires after
 * 5 minutes, it can be tried 5 times, and a new one can be sent once a minute.
 */
@Injectable()
export class OtpService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Creates a new code for the phone and returns it so the caller can send it. */
  async issue(phone: string): Promise<string> {
    const allowed = await this.redis.set(
      keys.cooldown(phone),
      '1',
      'EX',
      RESEND_COOLDOWN_SECONDS,
      'NX',
    )
    if (allowed !== 'OK') {
      throw new HttpException(
        'Please wait a minute before asking for a new code',
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
    await this.redis
      .multi()
      .set(keys.code(phone), hash(phone, code), 'EX', CODE_TTL_SECONDS)
      .del(keys.attempts(phone))
      .exec()
    return code
  }

  /** The code could not be sent: forget it and lift the cooldown so the rider can retry. */
  async release(phone: string): Promise<void> {
    await this.redis.del(keys.cooldown(phone), keys.code(phone))
  }

  /** True only for the current, unexpired code. A correct code can be used once. */
  async verify(phone: string, code: string): Promise<boolean> {
    const stored = await this.redis.get(keys.code(phone))
    if (!stored) return false

    const attempts = await this.redis.incr(keys.attempts(phone))
    await this.redis.expire(keys.attempts(phone), CODE_TTL_SECONDS)
    if (attempts > MAX_ATTEMPTS) {
      await this.redis.del(keys.code(phone))
      return false
    }

    const matches = timingSafeEqual(Buffer.from(stored), Buffer.from(hash(phone, code)))
    if (matches) await this.redis.del(keys.code(phone), keys.attempts(phone))
    return matches
  }
}

function hash(phone: string, code: string): string {
  return createHash('sha256').update(`${phone}:${code}`).digest('hex')
}

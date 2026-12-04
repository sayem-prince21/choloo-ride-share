import { HttpException } from '@nestjs/common'
import type { Redis } from 'ioredis'
import { OtpService } from './otp.service.js'

/** Just enough of Redis for OtpService, kept in memory. Expiry is not simulated. */
function createFakeRedis() {
  const store = new Map<string, string>()
  const fake = {
    async get(key: string) {
      return store.get(key) ?? null
    },
    async set(key: string, value: string, ...options: unknown[]) {
      if (options.includes('NX') && store.has(key)) return null
      store.set(key, value)
      return 'OK'
    },
    async del(...keys: string[]) {
      keys.forEach((key) => store.delete(key))
      return keys.length
    },
    async incr(key: string) {
      const next = Number(store.get(key) ?? 0) + 1
      store.set(key, String(next))
      return next
    },
    async expire() {
      return 1
    },
    multi() {
      const queued: (() => Promise<unknown>)[] = []
      const chain = {
        set: (key: string, value: string) => (queued.push(() => fake.set(key, value)), chain),
        del: (key: string) => (queued.push(() => fake.del(key)), chain),
        exec: async () => Promise.all(queued.map((run) => run())),
      }
      return chain
    },
  }
  return { fake: fake as unknown as Redis, store }
}

describe('OtpService', () => {
  const phone = '01712345678'

  it('accepts the code it issued, but only once', async () => {
    const { fake } = createFakeRedis()
    const otp = new OtpService(fake)
    const code = await otp.issue(phone)

    expect(code).toMatch(/^\d{6}$/)
    await expect(otp.verify(phone, code)).resolves.toBe(true)
    await expect(otp.verify(phone, code)).resolves.toBe(false)
  })

  it('never stores the code itself', async () => {
    const { fake, store } = createFakeRedis()
    const code = await new OtpService(fake).issue(phone)

    expect([...store.values()]).not.toContain(code)
  })

  it('rejects a wrong code', async () => {
    const { fake } = createFakeRedis()
    const otp = new OtpService(fake)
    const code = await otp.issue(phone)
    const wrong = code === '111111' ? '222222' : '111111'

    await expect(otp.verify(phone, wrong)).resolves.toBe(false)
  })

  it('locks the code after 5 wrong attempts, even if the 6th is right', async () => {
    const { fake } = createFakeRedis()
    const otp = new OtpService(fake)
    const code = await otp.issue(phone)
    const wrong = code === '111111' ? '222222' : '111111'

    for (let i = 0; i < 5; i++) await otp.verify(phone, wrong)
    await expect(otp.verify(phone, code)).resolves.toBe(false)
  })

  it('refuses to send a second code within the cooldown', async () => {
    const { fake } = createFakeRedis()
    const otp = new OtpService(fake)
    await otp.issue(phone)

    await expect(otp.issue(phone)).rejects.toBeInstanceOf(HttpException)
  })
})

import { describe, expect, it } from 'vitest'
import { CircuitBreaker, CircuitOpenError } from './circuit-breaker.js'
import { AllProvidersFailedError, failover } from './failover.js'

function clock() {
  let t = 1_000_000
  return { now: () => t, advance: (ms: number) => (t += ms) }
}
const ok = () => Promise.resolve('ok')
const boom = () => Promise.reject(new Error('timeout'))

describe('CircuitBreaker', () => {
  it('opens after the threshold of failures in a row and then fails fast', async () => {
    const c = clock()
    const breaker = new CircuitBreaker('sms', { failureThreshold: 3, openMs: 1000, now: c.now })
    for (let i = 0; i < 3; i++) await expect(breaker.run(boom)).rejects.toThrow('timeout')
    expect(breaker.state).toBe('open')
    let called = false
    await expect(
      breaker.run(async () => {
        called = true
      }),
    ).rejects.toBeInstanceOf(CircuitOpenError)
    expect(called).toBe(false)
  })

  it('a success resets the failure count', async () => {
    const breaker = new CircuitBreaker('sms', { failureThreshold: 2 })
    await expect(breaker.run(boom)).rejects.toThrow()
    await breaker.run(ok)
    await expect(breaker.run(boom)).rejects.toThrow()
    expect(breaker.state).toBe('closed')
  })

  it('lets one trial through after the wait; success closes it', async () => {
    const c = clock()
    const breaker = new CircuitBreaker('maps', { failureThreshold: 1, openMs: 1000, now: c.now })
    await expect(breaker.run(boom)).rejects.toThrow()
    c.advance(1000)
    expect(breaker.available).toBe(true)
    let release!: () => void
    const trial = breaker.run(() => new Promise<string>((r) => (release = () => r('ok'))))
    // A second caller during the trial is turned away, not piled on the sick service.
    await expect(breaker.run(ok)).rejects.toBeInstanceOf(CircuitOpenError)
    release()
    await expect(trial).resolves.toBe('ok')
    expect(breaker.state).toBe('closed')
  })

  it('a failed trial opens it again for another full wait', async () => {
    const c = clock()
    const breaker = new CircuitBreaker('maps', { failureThreshold: 1, openMs: 1000, now: c.now })
    await expect(breaker.run(boom)).rejects.toThrow()
    c.advance(1000)
    await expect(breaker.run(boom)).rejects.toThrow('timeout')
    expect(breaker.state).toBe('open')
    c.advance(999)
    await expect(breaker.run(ok)).rejects.toBeInstanceOf(CircuitOpenError)
  })

  it('errors that say nothing about the service do not count', async () => {
    const breaker = new CircuitBreaker('pay', { failureThreshold: 1 })
    const refused = () => Promise.reject(new Error('insufficient balance'))
    await expect(breaker.run(refused, () => false)).rejects.toThrow()
    expect(breaker.state).toBe('closed')
  })

  it('reports state changes', async () => {
    const seen: string[] = []
    const breaker = new CircuitBreaker('x', { failureThreshold: 1 }, (b) => seen.push(b.state))
    await expect(breaker.run(boom)).rejects.toThrow()
    expect(seen).toEqual(['open'])
    expect(breaker.snapshot().lastError).toBe('timeout')
  })
})

describe('failover', () => {
  it('uses the first provider that answers and says which', async () => {
    const result = await failover([
      { name: 'google', run: boom },
      { name: 'barikoi', run: ok },
    ])
    expect(result).toMatchObject({ value: 'ok', provider: 'barikoi' })
    expect(result.skipped).toEqual([{ provider: 'google', reason: 'timeout' }])
  })

  it('skips a provider whose circuit is open without calling it', async () => {
    const google = new CircuitBreaker('google', { failureThreshold: 1 })
    await expect(google.run(boom)).rejects.toThrow()
    let calls = 0
    const result = await failover([
      {
        name: 'google',
        breaker: google,
        run: async () => {
          calls++
          return 'g'
        },
      },
      { name: 'local', run: ok },
    ])
    expect(calls).toBe(0)
    expect(result.skipped[0]?.reason).toBe('circuit open')
  })

  it('fails with every reason when nobody answers', async () => {
    await expect(
      failover([
        { name: 'a', run: boom },
        { name: 'b', run: boom },
      ]),
    ).rejects.toBeInstanceOf(AllProvidersFailedError)
  })
})

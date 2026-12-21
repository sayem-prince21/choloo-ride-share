import type { Redis } from 'ioredis'
import { describe, expect, it } from 'vitest'
import { BreakerRegistry } from '../../infrastructure/resilience/breaker-registry.js'
import { FailoverSmsSender } from './failover-sms.sender.js'
import type { SmsGateway } from './sms-sender.js'
import { SmsUnavailableError } from './sms-sender.js'

const redis = { set: async () => 'OK', del: async () => 1 } as unknown as Redis

function gateway(name: string, behaviour: { down?: boolean }) {
  const sent: string[] = []
  const g: SmsGateway & { sent: string[]; calls: number } = {
    name,
    sent,
    calls: 0,
    async send(phone) {
      g.calls++
      if (behaviour.down) throw new Error(`${name} timeout`)
      sent.push(phone)
    },
  }
  return g
}

describe('FailoverSmsSender', () => {
  it('sends through the main gateway when it works', async () => {
    const main = gateway('main', {})
    const backup = gateway('backup', {})
    await new FailoverSmsSender([main, backup], new BreakerRegistry(redis), {}).send(
      '01711111111',
      'hi',
    )
    expect(main.sent).toEqual(['01711111111'])
    expect(backup.calls).toBe(0)
  })

  it('moves to the backup gateway when the main one fails, then stops trying the main one', async () => {
    const state = { down: true }
    const main = gateway('main', state)
    const backup = gateway('backup', {})
    const sms = new FailoverSmsSender([main, backup], new BreakerRegistry(redis), {
      failureThreshold: 2,
      openMs: 60_000,
    })
    for (let i = 0; i < 4; i++) await sms.send(`0171111111${i}`, 'code')
    expect(backup.sent).toHaveLength(4)
    expect(main.calls).toBe(2)
  })

  it('says SMS is unavailable when every gateway fails', async () => {
    const sms = new FailoverSmsSender(
      [gateway('a', { down: true }), gateway('b', { down: true })],
      new BreakerRegistry(redis),
      {},
    )
    await expect(sms.send('01711111111', 'code')).rejects.toBeInstanceOf(SmsUnavailableError)
  })
})

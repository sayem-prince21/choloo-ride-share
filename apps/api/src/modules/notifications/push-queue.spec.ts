import { describe, expect, it } from 'vitest'
import { bullConnection } from './push-queue.js'

describe('bullConnection', () => {
  it('reads host, port, password and db from REDIS_URL', () => {
    expect(bullConnection('redis://:s%40cret@redis:6380/2')).toMatchObject({
      host: 'redis',
      port: 6380,
      password: 's@cret',
      db: 2,
      maxRetriesPerRequest: null,
    })
  })
  it('defaults the port and db, and uses TLS for rediss://', () => {
    expect(bullConnection('redis://localhost')).toMatchObject({ port: 6379, db: 0, tls: undefined })
    expect(bullConnection('rediss://cache.example.com:6380')).toMatchObject({ tls: {} })
  })
})

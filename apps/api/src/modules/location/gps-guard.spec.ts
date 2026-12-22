import { describe, expect, it } from 'vitest'
import { FIX_STALE_MS, checkFix, nextHistory } from './gps-guard.js'
import type { Fix } from './gps-guard.js'

const dhanmondi = { lat: 23.7465, lng: 90.376 }
const gulshan = { lat: 23.7806, lng: 90.4163 } // ~5.5 km away
const now = 1_000_000_000
const at = (fix: Fix) => ({ last: fix, anchor: fix })

describe('checkFix', () => {
  it('accepts a normal first ping', () => {
    expect(checkFix(dhanmondi, null, now)).toBeNull()
  })

  it('rejects a position from a fake GPS app', () => {
    expect(checkFix({ ...dhanmondi, mocked: true }, null, now)?.kind).toBe('mock_location')
  })

  it('rejects positions outside Bangladesh', () => {
    expect(checkFix({ lat: 22.5726, lng: 88.3639 - 1 }, null, now)?.kind).toBe(
      'outside_service_area',
    )
    expect(checkFix({ lat: 51.5, lng: -0.12 }, null, now)?.kind).toBe('outside_service_area')
  })

  it('rejects a jump across the city in a few seconds', () => {
    const problem = checkFix(gulshan, at({ ...dhanmondi, at: now - 4000 }), now)
    expect(problem?.kind).toBe('impossible_speed')
    expect(problem?.details['kmh']).toBeGreaterThan(1000)
  })

  it('accepts the same trip at a real speed (5.5 km in 10 minutes)', () => {
    expect(checkFix(gulshan, at({ ...dhanmondi, at: now - 9.5 * 60_000 }), now)).toBeNull()
  })

  it('ignores GPS wobble under 300 m, however fast it looks', () => {
    const near = { lat: dhanmondi.lat + 0.002, lng: dhanmondi.lng } // ~220 m
    expect(checkFix(near, at({ ...dhanmondi, at: now - 500 }), now)).toBeNull()
  })

  it('catches a fake GPS app moving the driver in small hops', () => {
    // 280 m every 2 s (~500 km/h): each hop alone is "wobble", but not against the anchor.
    let history = nextHistory(null, { ...dhanmondi, at: now })
    let caught = false
    for (let i = 1; i <= 10 && !caught; i++) {
      const fix = { lat: dhanmondi.lat + 0.0025 * i, lng: dhanmondi.lng, at: now + 2000 * i }
      const problem = checkFix(fix, history, fix.at)
      if (problem) caught = problem.kind === 'impossible_speed'
      else history = nextHistory(history, fix)
    }
    expect(caught).toBe(true)
  })

  it('accepts a real ride in many small steps (40 km/h)', () => {
    let history = nextHistory(null, { ...dhanmondi, at: now })
    for (let i = 1; i <= 60; i++) {
      // 45 m every 4 s = 40 km/h
      const fix = { lat: dhanmondi.lat + 0.000405 * i, lng: dhanmondi.lng, at: now + 4000 * i }
      expect(checkFix(fix, history, fix.at)).toBeNull()
      history = nextHistory(history, fix)
    }
  })

  it('treats a ping after a long silence as a fresh start', () => {
    expect(checkFix(gulshan, at({ ...dhanmondi, at: now - FIX_STALE_MS - 1 }), now)).toBeNull()
  })
})

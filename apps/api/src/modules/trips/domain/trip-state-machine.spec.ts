import { TRIP_STATUSES } from '@choloo/types'
import {
  InvalidTripTransitionError,
  assertCanTransition,
  canTransition,
  isFinal,
} from './trip-state-machine.js'

describe('trip state machine', () => {
  it('follows the happy path from request to completion', () => {
    expect(canTransition('requested', 'accepted')).toBe(true)
    expect(canTransition('accepted', 'driver_arrived')).toBe(true)
    expect(canTransition('driver_arrived', 'in_progress')).toBe(true)
    expect(canTransition('in_progress', 'completed')).toBe(true)
  })

  it('allows cancelling until the ride starts, but not after', () => {
    expect(canTransition('requested', 'cancelled')).toBe(true)
    expect(canTransition('accepted', 'cancelled')).toBe(true)
    expect(canTransition('driver_arrived', 'cancelled')).toBe(true)
    expect(canTransition('in_progress', 'cancelled')).toBe(false)
  })

  it('never skips a step', () => {
    expect(canTransition('requested', 'completed')).toBe(false)
    expect(canTransition('accepted', 'in_progress')).toBe(false)
  })

  it('treats completed and cancelled as final', () => {
    expect(isFinal('completed')).toBe(true)
    expect(isFinal('cancelled')).toBe(true)
    for (const status of TRIP_STATUSES) {
      expect(canTransition('completed', status)).toBe(false)
      expect(canTransition('cancelled', status)).toBe(false)
    }
  })

  it('throws a descriptive error for a forbidden move', () => {
    expect(() => assertCanTransition('completed', 'requested')).toThrow(InvalidTripTransitionError)
  })
})

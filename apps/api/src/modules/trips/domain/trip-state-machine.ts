import type { TripStatus } from '@choloo/types'

/**
 * The only allowed moves of a trip. Anything not listed here is a bug or an attack,
 * and is rejected before it reaches the database.
 *
 *   requested → accepted → driver_arrived → in_progress → completed
 *   Any of the first three can also go → cancelled.
 */
const TRANSITIONS: Readonly<Record<TripStatus, readonly TripStatus[]>> = {
  requested: ['accepted', 'cancelled'],
  accepted: ['driver_arrived', 'cancelled'],
  driver_arrived: ['in_progress', 'cancelled'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
}

export const ACTIVE_TRIP_STATUSES: readonly TripStatus[] = [
  'requested',
  'accepted',
  'driver_arrived',
  'in_progress',
]

export class InvalidTripTransitionError extends Error {
  constructor(
    readonly from: TripStatus,
    readonly to: TripStatus,
  ) {
    super(`A trip cannot go from "${from}" to "${to}"`)
    this.name = 'InvalidTripTransitionError'
  }
}

export function canTransition(from: TripStatus, to: TripStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

export function assertCanTransition(from: TripStatus, to: TripStatus): void {
  if (!canTransition(from, to)) throw new InvalidTripTransitionError(from, to)
}

export function isFinal(status: TripStatus): boolean {
  return TRANSITIONS[status].length === 0
}

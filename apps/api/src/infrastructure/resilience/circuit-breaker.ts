export type BreakerState = 'closed' | 'open' | 'half_open'

export interface BreakerOptions {
  /** Consecutive failures that open the circuit. */
  failureThreshold?: number
  /** How long it stays open before one trial call is let through. */
  openMs?: number
  /** For tests. */
  now?: () => number
}

export interface BreakerSnapshot {
  name: string
  state: BreakerState
  consecutiveFailures: number
  /** When the circuit last opened (ms since epoch), or null. */
  openedAt: number | null
  lastError: string | null
  lastErrorAt: number | null
}

/** Thrown without calling the service while the circuit is open. */
export class CircuitOpenError extends Error {
  constructor(
    readonly breaker: string,
    readonly retryInMs: number,
  ) {
    super(`${breaker} is unavailable (circuit open, next try in ${Math.ceil(retryInMs / 1000)} s)`)
    this.name = 'CircuitOpenError'
  }
}

/**
 * Stops calling an outside service that keeps failing, so riders get a fast answer (or the
 * next provider) instead of waiting for timeouts, and the service gets room to recover.
 *
 * closed → after `failureThreshold` failures in a row → open (calls fail at once)
 * open → after `openMs` → half_open: exactly one trial call goes through
 * half_open → trial succeeds → closed; trial fails → open again
 */
export class CircuitBreaker {
  private current: BreakerState = 'closed'
  private failures = 0
  private openedAt: number | null = null
  private trialInFlight = false
  private lastError: string | null = null
  private lastErrorAt: number | null = null
  private readonly threshold: number
  private readonly openMs: number
  private readonly now: () => number

  constructor(
    readonly name: string,
    options: BreakerOptions = {},
    private readonly onChange?: (breaker: CircuitBreaker) => void,
  ) {
    this.threshold = options.failureThreshold ?? 5
    this.openMs = options.openMs ?? 30_000
    this.now = options.now ?? Date.now
  }

  get state(): BreakerState {
    return this.current
  }

  /** True when a call would be attempted now (closed, or open long enough for a trial). */
  get available(): boolean {
    return this.current === 'closed' || (this.current === 'open' && this.waitLeft() === 0)
  }

  /**
   * Runs `call` through the breaker. `countsAsFailure` lets callers ignore errors that say
   * nothing about the service's health (a rider's bad input, a business refusal).
   */
  async run<T>(
    call: () => Promise<T>,
    countsAsFailure: (error: unknown) => boolean = () => true,
  ): Promise<T> {
    if (this.current === 'open') {
      const wait = this.waitLeft()
      if (wait > 0) throw new CircuitOpenError(this.name, wait)
      this.setState('half_open')
    }
    if (this.current === 'half_open') {
      if (this.trialInFlight) throw new CircuitOpenError(this.name, this.openMs)
      this.trialInFlight = true
    }
    const trial = this.current === 'half_open'
    try {
      const result = await call()
      this.failures = 0
      if (trial || this.current !== 'closed') this.setState('closed')
      return result
    } catch (error) {
      if (countsAsFailure(error)) this.recordFailure(error)
      else if (trial) this.setState('closed')
      throw error
    } finally {
      if (trial) this.trialInFlight = false
    }
  }

  snapshot(): BreakerSnapshot {
    return {
      name: this.name,
      state: this.current === 'open' && this.waitLeft() === 0 ? 'half_open' : this.current,
      consecutiveFailures: this.failures,
      openedAt: this.openedAt,
      lastError: this.lastError,
      lastErrorAt: this.lastErrorAt,
    }
  }

  private recordFailure(error: unknown): void {
    this.failures += 1
    this.lastError = (error instanceof Error ? error.message : String(error)).slice(0, 300)
    this.lastErrorAt = this.now()
    if (this.current === 'half_open' || this.failures >= this.threshold) {
      this.openedAt = this.now()
      this.setState('open')
    }
  }

  private waitLeft(): number {
    return Math.max(0, (this.openedAt ?? 0) + this.openMs - this.now())
  }

  private setState(state: BreakerState): void {
    if (state === this.current) return
    this.current = state
    if (state === 'closed') this.openedAt = null
    this.onChange?.(this)
  }
}

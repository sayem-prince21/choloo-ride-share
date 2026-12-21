import type { CircuitBreaker } from './circuit-breaker.js'
import { CircuitOpenError } from './circuit-breaker.js'

export interface FailoverStep<T> {
  /** The provider's name, as shown on Admin → System. */
  name: string
  /** Omit for a local fallback that cannot go down (e.g. a built-in list). */
  breaker?: CircuitBreaker
  run: () => Promise<T>
}

export interface FailoverResult<T> {
  value: T
  provider: string
  /** Providers that were skipped or failed before this one answered. */
  skipped: { provider: string; reason: string }[]
}

/** Every provider failed or was skipped. `attempts` says why, in order. */
export class AllProvidersFailedError extends Error {
  constructor(readonly attempts: { provider: string; reason: string }[]) {
    super(`No provider answered: ${attempts.map((a) => `${a.provider} (${a.reason})`).join('; ')}`)
    this.name = 'AllProvidersFailedError'
  }
}

/**
 * Tries providers in order. One whose circuit is open is skipped at once, so a dead primary
 * costs nothing after it has failed a few times; the next provider answers instead.
 */
export async function failover<T>(steps: FailoverStep<T>[]): Promise<FailoverResult<T>> {
  const skipped: FailoverResult<T>['skipped'] = []
  for (const step of steps) {
    try {
      const value = step.breaker ? await step.breaker.run(step.run) : await step.run()
      return { value, provider: step.name, skipped }
    } catch (error) {
      skipped.push({
        provider: step.name,
        reason:
          error instanceof CircuitOpenError
            ? 'circuit open'
            : (error instanceof Error ? error.message : String(error)).slice(0, 200),
      })
    }
  }
  throw new AllProvidersFailedError(skipped)
}

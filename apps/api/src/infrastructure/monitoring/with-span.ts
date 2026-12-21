import { SpanStatusCode, trace } from '@opentelemetry/api'

const tracer = trace.getTracer('choloo')

/**
 * Runs background work (a queue job, an outbox event) inside its own trace, so its database
 * and Redis calls are recorded like a request's. Without tracing configured this costs
 * nothing: the API returns a no-op span.
 */
export async function withSpan<T>(
  name: string,
  attributes: Record<string, string | number>,
  work: () => Promise<T>,
): Promise<T> {
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await work()
    } catch (error) {
      span.recordException(error instanceof Error ? error : String(error))
      span.setStatus({ code: SpanStatusCode.ERROR })
      throw error
    } finally {
      span.end()
    }
  })
}

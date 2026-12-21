/**
 * Loaded before the app: `node --import ./dist/telemetry.js dist/main.js` (and worker.js).
 * It has to run first, because tracing works by wrapping http, express, pg and ioredis as
 * they are loaded. Everything here is off unless its environment variable is set:
 *
 * - OTEL_EXPORTER_OTLP_ENDPOINT: send traces (OTLP over HTTP) to a collector, e.g. Grafana
 *   Tempo, Jaeger or a vendor. Standard OTEL_* variables (OTEL_SERVICE_NAME,
 *   OTEL_TRACES_SAMPLER, OTEL_TRACES_SAMPLER_ARG, OTEL_EXPORTER_OTLP_HEADERS) also apply.
 * - SENTRY_DSN: report crashes and unexpected (5xx) errors to Sentry.
 *
 * The variables are read straight from process.env because this runs before Nest's config
 * validation; config/env.ts lists them too, so they are validated and documented there.
 */
import { register } from 'node:module'
import { createAddHookMessageChannel } from 'import-in-the-middle'
import { onTelemetryShutdown } from './infrastructure/monitoring/telemetry-shutdown.js'

const otlp = process.env.OTEL_EXPORTER_OTLP_ENDPOINT
const sentryDsn = process.env.SENTRY_DSN

if (otlp) {
  // Lets the instrumentations wrap modules that are loaded with `import` (this app is ESM).
  const { registerOptions, waitForAllMessagesAcknowledged } = createAddHookMessageChannel()
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url, registerOptions)

  const { NodeSDK } = await import('@opentelemetry/sdk-node')
  const { OTLPTraceExporter } = await import('@opentelemetry/exporter-trace-otlp-http')
  const { HttpInstrumentation } = await import('@opentelemetry/instrumentation-http')
  const { ExpressInstrumentation, ExpressLayerType } =
    await import('@opentelemetry/instrumentation-express')
  const { PgInstrumentation } = await import('@opentelemetry/instrumentation-pg')
  const { IORedisInstrumentation } = await import('@opentelemetry/instrumentation-ioredis')
  const { PinoInstrumentation } = await import('@opentelemetry/instrumentation-pino')

  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME ?? 'choloo-api',
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      new HttpInstrumentation({
        // Health checks and metric scrapes every few seconds would drown real traffic.
        ignoreIncomingRequestHook: (req) =>
          Boolean(req.url?.startsWith('/api/v1/health') || req.url === '/metrics'),
      }),
      // One span per route handler; helmet, cors and body parsers on every request are noise.
      new ExpressInstrumentation({ ignoreLayersType: [ExpressLayerType.MIDDLEWARE] }),
      // Query text without values: phone numbers and PINs stay out of the traces. Queries
      // outside a request (the outbox relay polling every second) would be a flood of
      // one-span traces, so only queries inside a traced request or job are kept.
      new PgInstrumentation({ enhancedDatabaseReporting: false, requireParentSpan: true }),
      new IORedisInstrumentation({
        requireParentSpan: true,
        // Keys hold phone numbers (otp:code:017…): record the command and key family only.
        dbStatementSerializer: (command, args) =>
          `${command} ${typeof args[0] === 'string' ? `${args[0].split(':')[0]}:…` : ''}`.trim(),
      }),
      // Adds trace_id/span_id to every log line, so a log leads to its trace.
      new PinoInstrumentation(),
    ],
  })
  sdk.start()
  await waitForAllMessagesAcknowledged()
  onTelemetryShutdown(() => sdk.shutdown())
}

if (sentryDsn) {
  const Sentry = await import('@sentry/node')
  Sentry.init({
    dsn: sentryDsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    release: process.env.SENTRY_RELEASE,
    // Errors only: traces go through OpenTelemetry above, so Sentry must not set up its own.
    tracesSampleRate: 0,
    enableOpenTelemetrySetup: false,
    // Never send request bodies, headers, cookies, query strings, users or SQL values: they hold
    // phone numbers, PINs and tokens. Errors arrive with stack trace, route and our tags only.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
    },
  })
  onTelemetryShutdown(() => Sentry.close(2000))
}

/**
 * src/telemetry.ts starts tracing and Sentry before Nest exists; Nest stops them on
 * shutdown, after the last request, so the final spans and errors are still sent.
 * (Listening for SIGTERM in telemetry.ts itself would keep the process from exiting.)
 */
const tasks: (() => Promise<unknown>)[] = []

export function onTelemetryShutdown(task: () => Promise<unknown>): void {
  tasks.push(task)
}

export async function shutdownTelemetry(): Promise<void> {
  await Promise.allSettled(tasks.map((task) => task()))
}

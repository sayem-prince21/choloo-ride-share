import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { Logger } from 'nestjs-pino'
import { AppModule } from './app.module.js'

/**
 * Background worker process: sends queued pushes (and later other jobs) without serving
 * HTTP. Run one or more of these next to the API copies:
 *   PUSH_WORKER_ENABLED=true OUTBOX_RELAY_ENABLED=false node dist/worker.js
 * The API copies then run with PUSH_WORKER_ENABLED=false.
 */
async function bootstrap(): Promise<void> {
  process.env.PUSH_WORKER_ENABLED = 'true'
  // Outbox handlers emit socket events, which only the API processes can do.
  process.env.OUTBOX_RELAY_ENABLED = 'false'
  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true })
  app.useLogger(app.get(Logger))
  app.enableShutdownHooks()
  await app.init()
}

void bootstrap()

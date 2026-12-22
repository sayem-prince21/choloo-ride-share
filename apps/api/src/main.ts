import 'reflect-metadata'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import helmet from 'helmet'
import { Logger } from 'nestjs-pino'
import { AppModule } from './app.module.js'
import { MetricsService } from './infrastructure/metrics/metrics.service.js'
import { RealtimeService } from './modules/realtime/realtime.service.js'
import type { Env } from './config/env.js'

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true })
  const config = app.get<ConfigService<Env, true>>(ConfigService)

  app.useLogger(app.get(Logger))
  app.setGlobalPrefix('api/v1')
  app.use(app.get(MetricsService).httpMiddleware())
  // Security headers (HSTS, no MIME sniffing, no framing, …).
  app.use(helmet())
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }) })
  app.enableShutdownHooks()
  // Behind Nginx (and Cloudflare) the client IP arrives in X-Forwarded-For. Trust
  // exactly as many proxies as we run, so a client can't fake its IP for rate limits.
  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }))

  await app.init()
  app.get(RealtimeService).attach(app.getHttpServer())
  // Keep idle connections open longer than Nginx (and load testers) reuse them. With Node's
  // default 5 s, a request sent on a connection the server is just closing fails (EOF).
  const server = app.getHttpServer() as import('node:http').Server
  server.keepAliveTimeout = 65_000
  server.headersTimeout = 66_000
  await app.listen(config.get('PORT', { infer: true }), '0.0.0.0')
}

void bootstrap()

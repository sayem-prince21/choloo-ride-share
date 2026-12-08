import 'reflect-metadata'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { Logger } from 'nestjs-pino'
import { AppModule } from './app.module.js'
import { RealtimeService } from './modules/realtime/realtime.service.js'
import type { Env } from './config/env.js'

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true })
  const config = app.get<ConfigService<Env, true>>(ConfigService)

  app.useLogger(app.get(Logger))
  app.setGlobalPrefix('api/v1')
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }) })
  app.enableShutdownHooks()

  await app.init()
  app.get(RealtimeService).attach(app.getHttpServer())
  await app.listen(config.get('PORT', { infer: true }), '0.0.0.0')
}

void bootstrap()

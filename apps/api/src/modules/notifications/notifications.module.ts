import { Global, Inject, Module } from '@nestjs/common'
import type { OnModuleDestroy } from '@nestjs/common'
import { Queue } from 'bullmq'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { BreakerRegistry } from '../../infrastructure/resilience/breaker-registry.js'
import { ConsoleSmsSender } from './console-sms.sender.js'
import { FailoverSmsSender } from './failover-sms.sender.js'
import { DevicesController } from './devices.controller.js'
import { ExpoPushSender } from './expo-push.sender.js'
import { PUSH_QUEUE, PUSH_QUEUE_NAME, bullConnection } from './push-queue.js'
import { PUSH_SENDER } from './push-sender.js'
import { PushWorker } from './push.worker.js'
import { PushService } from './push.service.js'
import { SMS_SENDER } from './sms-sender.js'

@Global()
@Module({
  controllers: [DevicesController],
  providers: [
    PushService,
    PushWorker,
    { provide: PUSH_SENDER, useClass: ExpoPushSender },
    {
      provide: PUSH_QUEUE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new Queue(PUSH_QUEUE_NAME, {
          connection: bullConnection(config.get('REDIS_URL', { infer: true })),
        }),
    },
    {
      provide: SMS_SENDER,
      inject: [ConfigService, BreakerRegistry],
      useFactory: (config: ConfigService<Env, true>, breakers: BreakerRegistry) => {
        if (config.get('NODE_ENV', { infer: true }) === 'production') {
          // Step 1c: add real gateways (SmsGateway), main one first and a second
          // Bangladeshi provider as backup, and pass them to FailoverSmsSender here.
          throw new Error('No SMS provider is configured for production')
        }
        return new FailoverSmsSender([new ConsoleSmsSender()], breakers, {
          failureThreshold: config.get('BREAKER_FAILURE_THRESHOLD', { infer: true }),
          openMs: config.get('BREAKER_OPEN_SECONDS', { infer: true }) * 1000,
        })
      },
    },
  ],
  exports: [SMS_SENDER, PushService, PUSH_QUEUE],
})
export class NotificationsModule implements OnModuleDestroy {
  constructor(@Inject(PUSH_QUEUE) private readonly queue: Queue) {}

  async onModuleDestroy(): Promise<void> {
    await this.queue.close()
  }
}

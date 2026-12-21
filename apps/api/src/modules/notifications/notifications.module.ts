import { Global, Inject, Module } from '@nestjs/common'
import type { OnModuleDestroy } from '@nestjs/common'
import { Queue } from 'bullmq'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { ConsoleSmsSender } from './console-sms.sender.js'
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
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        if (config.get('NODE_ENV', { infer: true }) === 'production') {
          // Add a real gateway (e.g. a local Bangladeshi SMS provider) that
          // implements SmsSender, and return it here before going live.
          throw new Error('No SMS provider is configured for production')
        }
        return new ConsoleSmsSender()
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

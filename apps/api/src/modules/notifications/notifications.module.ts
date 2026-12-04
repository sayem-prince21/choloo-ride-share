import { Global, Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { ConsoleSmsSender } from './console-sms.sender.js'
import { SMS_SENDER } from './sms-sender.js'

@Global()
@Module({
  providers: [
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
  exports: [SMS_SENDER],
})
export class NotificationsModule {}

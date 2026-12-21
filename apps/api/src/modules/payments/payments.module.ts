import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Redis } from 'ioredis'
import type { Env } from '../../config/env.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { TripsModule } from '../trips/trips.module.js'
import { LedgerService } from './ledger.service.js'
import { PaymentsController } from './payments.controller.js'
import { PAYMENT_PROVIDERS, PaymentsService } from './payments.service.js'
import type { Providers } from './payments.service.js'
import { BkashProvider } from './providers/bkash.provider.js'
import { SslcommerzProvider } from './providers/sslcommerz.provider.js'

@Module({
  imports: [TripsModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    LedgerService,
    {
      // A provider exists only when all its credentials are set.
      provide: PAYMENT_PROVIDERS,
      inject: [ConfigService, REDIS],
      useFactory: (config: ConfigService<Env, true>, redis: Redis): Providers => {
        const env = <K extends keyof Env>(key: K) => config.get(key, { infer: true })
        const publicUrl = env('PUBLIC_API_URL')
        const bkash =
          env('BKASH_BASE_URL') &&
          env('BKASH_APP_KEY') &&
          env('BKASH_APP_SECRET') &&
          env('BKASH_USERNAME') &&
          env('BKASH_PASSWORD')
            ? new BkashProvider(
                {
                  baseUrl: env('BKASH_BASE_URL') as string,
                  appKey: env('BKASH_APP_KEY') as string,
                  appSecret: env('BKASH_APP_SECRET') as string,
                  username: env('BKASH_USERNAME') as string,
                  password: env('BKASH_PASSWORD') as string,
                  callbackUrl: `${publicUrl}/payments/bkash/callback`,
                },
                redis,
              )
            : null
        const card =
          env('SSLCOMMERZ_STORE_ID') && env('SSLCOMMERZ_STORE_PASSWORD')
            ? new SslcommerzProvider({
                baseUrl: env('SSLCOMMERZ_BASE_URL'),
                storeId: env('SSLCOMMERZ_STORE_ID') as string,
                storePassword: env('SSLCOMMERZ_STORE_PASSWORD') as string,
                ipnUrl: `${publicUrl}/payments/sslcommerz/ipn`,
                returnUrl: `${publicUrl}/payments/sslcommerz/return`,
              })
            : null
        return { bkash, card }
      },
    },
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}

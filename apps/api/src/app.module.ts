import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { LoggerModule } from 'nestjs-pino'
import { validateEnv } from './config/env.js'
import { DatabaseModule } from './infrastructure/database/database.module.js'
import { RedisModule } from './infrastructure/redis/redis.module.js'
import { AuthModule } from './modules/auth/auth.module.js'
import { DispatchModule } from './modules/dispatch/dispatch.module.js'
import { HealthModule } from './modules/health/health.module.js'
import { LocationModule } from './modules/location/location.module.js'
import { NotificationsModule } from './modules/notifications/notifications.module.js'
import { RealtimeModule } from './modules/realtime/realtime.module.js'
import { AuditModule } from './modules/audit/audit.module.js'
import { TeamModule } from './modules/team/team.module.js'
import { OutboxModule } from './infrastructure/outbox/outbox.module.js'
import { StorageModule } from './infrastructure/storage/storage.module.js'
import { KycModule } from './modules/kyc/kyc.module.js'
import { PaymentsModule } from './modules/payments/payments.module.js'
import { PlacesModule } from './modules/places/places.module.js'
import { PricingModule } from './modules/pricing/pricing.module.js'
import { TripsModule } from './modules/trips/trips.module.js'
import { ChatModule } from './modules/chat/chat.module.js'
import { SafetyModule } from './modules/safety/safety.module.js'
import { EarningsModule } from './modules/earnings/earnings.module.js'
import { APP_FILTER } from '@nestjs/core'
import { SentryExceptionFilter } from './infrastructure/monitoring/sentry-exception.filter.js'
import { MetricsModule } from './infrastructure/metrics/metrics.module.js'
import { ResilienceModule } from './infrastructure/resilience/resilience.module.js'
import { HeatmapModule } from './modules/heatmap/heatmap.module.js'
import { SystemModule } from './modules/system/system.module.js'
import { SchedulingModule } from './modules/scheduling/scheduling.module.js'
import { SupportModule } from './modules/support/support.module.js'
import { UsersModule } from './modules/users/users.module.js'

@Module({
  imports: [
    // Infrastructure: shared by every feature module.
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
      },
    }),
    DatabaseModule,
    RedisModule,
    ResilienceModule,
    MetricsModule,
    OutboxModule,
    StorageModule,
    RealtimeModule,

    // Feature modules: one per service in docs/architecture.md.
    HealthModule,
    AuthModule,
    UsersModule,
    NotificationsModule,
    PricingModule,
    LocationModule,
    DispatchModule,
    TripsModule,
    ChatModule,
    SafetyModule,
    SupportModule,
    SchedulingModule,
    EarningsModule,
    HeatmapModule,
    SystemModule,
    PlacesModule,
    AuditModule,
    TeamModule,
    KycModule,
    PaymentsModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: SentryExceptionFilter }],
})
export class AppModule {}

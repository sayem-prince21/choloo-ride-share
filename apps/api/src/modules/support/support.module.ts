import { Module } from '@nestjs/common'
import { RateLimiter } from '../../common/rate-limit/rate-limiter.js'
import { AdminTicketsController, TicketsController } from './tickets.controller.js'
import { TicketsService } from './tickets.service.js'

@Module({
  controllers: [TicketsController, AdminTicketsController],
  providers: [TicketsService, RateLimiter],
})
export class SupportModule {}

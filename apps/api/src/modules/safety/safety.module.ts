import { Module } from '@nestjs/common'
import { RateLimiter } from '../../common/rate-limit/rate-limiter.js'
import { LocationModule } from '../location/location.module.js'
import {
  AdminSosController,
  SharePageController,
  TripSafetyController,
  TrustedContactsController,
} from './safety.controller.js'
import { SafetyService } from './safety.service.js'
import { TripSharesService } from './trip-shares.service.js'

@Module({
  imports: [LocationModule],
  controllers: [
    TrustedContactsController,
    TripSafetyController,
    SharePageController,
    AdminSosController,
  ],
  providers: [SafetyService, TripSharesService, RateLimiter],
})
export class SafetyModule {}

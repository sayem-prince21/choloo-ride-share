import { Module } from '@nestjs/common'
import { DispatchModule } from '../dispatch/dispatch.module.js'
import { PricingModule } from '../pricing/pricing.module.js'
import { UsersModule } from '../users/users.module.js'
import { AdminTripsController } from './admin-trips.controller.js'
import { TripsController } from './trips.controller.js'
import { TripsService } from './trips.service.js'

@Module({
  imports: [PricingModule, DispatchModule, UsersModule],
  controllers: [TripsController, AdminTripsController],
  providers: [TripsService],
})
export class TripsModule {}

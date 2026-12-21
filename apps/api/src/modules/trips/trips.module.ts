import { Module } from '@nestjs/common'
import { DispatchModule } from '../dispatch/dispatch.module.js'
import { LocationModule } from '../location/location.module.js'
import { PricingModule } from '../pricing/pricing.module.js'
import { UsersModule } from '../users/users.module.js'
import { QuestsModule } from '../quests/quests.module.js'
import { WalletModule } from '../wallet/wallet.module.js'
import { AdminTripsController } from './admin-trips.controller.js'
import { TripsController } from './trips.controller.js'
import { TripsService } from './trips.service.js'

@Module({
  imports: [PricingModule, DispatchModule, LocationModule, UsersModule, WalletModule, QuestsModule],
  controllers: [TripsController, AdminTripsController],
  providers: [TripsService],
  exports: [TripsService],
})
export class TripsModule {}

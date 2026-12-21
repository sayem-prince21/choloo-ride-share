import { Module } from '@nestjs/common'
import { LocationModule } from '../location/location.module.js'
import { AdminDriversController, DriverKycController } from './kyc.controller.js'
import { KycService } from './kyc.service.js'

@Module({
  imports: [LocationModule],
  controllers: [DriverKycController, AdminDriversController],
  providers: [KycService],
})
export class KycModule {}
